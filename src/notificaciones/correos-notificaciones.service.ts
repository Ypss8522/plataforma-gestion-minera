import { randomUUID } from "node:crypto";
import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { EnvioNotificacion, Prisma } from '@prisma/client';
import { recalcularSemaforoDocumento } from '../acreditacion/utils/recalculo.util';
import { PrismaService } from '../prisma/prisma.service';
import { CONTEXTO_NOTIFICACIONES, NotificacionesConfig, ZONA_LIMA } from './notificaciones.config';

const MINUTO = 60_000;
const ESPERAS = [1, 5, 30, 120].map(minutos => minutos * MINUTO);
const LIMA = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA_LIMA, dateStyle: 'short' });

@Injectable()
export class CorreosNotificacionesService {
  private readonly logger = new Logger(CorreosNotificacionesService.name);
  private preparando = false;
  private enviando = false;

  constructor(private readonly prisma: PrismaService, private readonly config: NotificacionesConfig) {}

  @Interval(60_000)
  async recuperarPendientes() {
    if (this.preparando) return;
    this.preparando = true;
    try {
      await this.preparar();
    } catch {
      this.logger.warn('No se pudieron preparar los correos. Se reintentará.');
    } finally {
      this.preparando = false;
    }
  }

  async preparar(ahora = new Date()) {
    if (!this.config.envioHabilitado) return;
    const fechaLocal = LIMA.format(ahora);
    const corte = new Date(fechaLocal + 'T07:00:00-05:00');
    if (ahora < corte || ahora < this.config.activaDesde) return;
    const expiraEn = new Date(corte.getTime() + 17 * 60 * MINUTO);

    await this.prisma.withRlsContext(CONTEXTO_NOTIFICACIONES, async (tx: Prisma.TransactionClient) => {
      const [bloqueo] = await tx.$queryRaw<{ adquirido: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(2307) AS adquirido
      `;
      if (!bloqueo.adquirido) return;
      // Cierra los lotes antiguos sin intentos antes de agrupar, incluso tras reiniciar ambos procesos.
      await tx.envioNotificacion.updateMany({
        where: { estado: 'PENDIENTE', expiraEn: { lte: ahora }, intentos: 0 },
        data: { estado: 'FALLIDO' },
      });
      // Recupera avisos de lotes vencidos que nunca llegaron al proveedor.
      await tx.notificacionVencimiento.updateMany({
        where: { envio: { expiraEn: { lte: ahora }, intentos: 0, estado: 'FALLIDO' } },
        data: { envioId: null },
      });
      const raiz = { fechaLocal, expiraEn, disponibleEn: ahora, remitente: this.config.remitente };
      const usuarios = await tx.usuario.findMany({
        where: {
          activo: true,
          OR: [
            { rol: 'RRHH', empresaId: { not: null } },
            { rol: 'TRABAJADOR', trabajador: { estadoGeneral: 'ACTIVO', notificaciones: {
              some: { envioId: null, creadaEn: { lte: corte } },
            } } },
          ],
        },
        select: { id: true, email: true, rol: true, empresaId: true, trabajadorId: true },
      });
      const generados = await tx.envioNotificacion.findMany({ where: { fechaLocal }, select: { usuarioId: true } });
      const idsGenerados = new Set(generados.map(envio => envio.usuarioId));
      const trabajadores = new Map(usuarios.filter(u => u.rol === 'TRABAJADOR' && !idsGenerados.has(u.id))
        .map(u => [u.trabajadorId, u]));
      const rrhh = usuarios.filter(u => u.rol === 'RRHH' && !idsGenerados.has(u.id));
      const empresas = rrhh.flatMap(u => u.empresaId ? [u.empresaId] : []);
      if (empresas.length) {
        const documentos = await tx.documento.findMany({
          where: { trabajador: { empresaId: { in: empresas }, estadoGeneral: 'ACTIVO' },
            documentoTipo: { requiereVencimiento: true }, reemplazadoPor: null },
          include: {
            documentoTipo: true,
            trabajador: { select: { empresaId: true, nombres: true, apellidos: true } },
          },
          orderBy: [{ fechaVencimiento: 'asc' }, { id: 'asc' }],
        });
        const pendientes = new Map<string, { proximos: string[]; vencidos: string[] }>();
        for (const doc of documentos) {
          const { estado } = recalcularSemaforoDocumento(doc, ahora);
          if (estado === 'VERDE') continue;
          const { empresaId, nombres, apellidos } = doc.trabajador;
          const grupos = pendientes.get(empresaId) ?? { proximos: [], vencidos: [] };
          const linea = `- ${nombres} ${apellidos} · ${doc.documentoTipo.nombre} · ${this.fecha(doc.fechaVencimiento)}`;
          (estado === 'AMARILLO' ? grupos.proximos : grupos.vencidos).push(linea);
          pendientes.set(empresaId, grupos);
        }
        await tx.envioNotificacion.createMany({ data: rrhh.map(u => {
          const grupos = pendientes.get(u.empresaId ?? '');
          return {
            ...raiz, usuarioId: u.id, rol: u.rol, empresaId: u.empresaId, trabajadorId: u.trabajadorId, destinatario: u.email, asunto: 'Resumen diario de vencimientos',
            cuerpo: ['Próximos a vencer', ...(grupos?.proximos ?? []), '', 'Vencidos', ...(grupos?.vencidos ?? [])].join('\n'),
          };
        }) });
      }

      if (!trabajadores.size) return;
      const avisos = await tx.notificacionVencimiento.findMany({
        where: { trabajadorId: { in: [...trabajadores.keys()].filter((id): id is string => id !== null) },
          envioId: null, creadaEn: { lte: corte }, documento: { reemplazadoPor: null } },
        orderBy: [{ creadaEn: 'asc' }, { id: 'asc' }],
      });
      const porTrabajador = new Map<string, typeof avisos>();
      for (const aviso of avisos) {
        const grupo = porTrabajador.get(aviso.trabajadorId) ?? [];
        grupo.push(aviso);
        porTrabajador.set(aviso.trabajadorId, grupo);
      }
      const lotes = [...porTrabajador].map(([trabajadorId, grupo]) => {
        const usuario = trabajadores.get(trabajadorId)!;
        return {
          id: randomUUID(), ...raiz, usuarioId: usuario.id, rol: usuario.rol, empresaId: usuario.empresaId, trabajadorId: usuario.trabajadorId, destinatario: usuario.email,
          asunto: 'Revisa tus documentos',
          cuerpo: [
            ...grupo.map(a => `- ${a.documentoTipo}: ${a.estado === 'AMARILLO' ? 'por vencer' : 'vencido'} · ${this.fecha(a.fechaVencimiento)}`),
            '', 'Entra a Mis notificaciones para revisar y renovar tus documentos.',
          ].join('\n'),
        };
      });
      await tx.envioNotificacion.createMany({ data: lotes });
      // Vincula los avisos al correo congelado en la misma transacción y en una sola escritura.
      if (lotes.length) {
        const idPorUsuario = new Map(lotes.map(lote => [lote.usuarioId, lote.id]));
        const filas = avisos.map(aviso =>
          Prisma.sql`(${aviso.id}, ${idPorUsuario.get(trabajadores.get(aviso.trabajadorId)!.id)})`);
        await tx.$executeRaw`
          UPDATE notificacion_vencimiento AS aviso SET envio_id = asignacion.envio_id
          FROM (VALUES ${Prisma.join(filas)}) AS asignacion(id, envio_id)
          WHERE aviso.id = asignacion.id
        `;
      }
    }, { timeout: 30_000 });
  }

  @Interval(1000)
  async consumirPendientes() {
    if (this.enviando) return;
    this.enviando = true;
    try {
      await this.enviarSiguiente();
    } catch {
      this.logger.warn('No se pudo procesar el envío pendiente.');
    } finally {
      this.enviando = false;
    }
  }

  async enviarSiguiente(ahora = new Date()) {
    if (!this.config.envioHabilitado) return;
    const lote = await this.prisma.withRlsContext(CONTEXTO_NOTIFICACIONES, async (tx: Prisma.TransactionClient) => {
      await tx.envioNotificacion.updateMany({
        where: { estado: 'PENDIENTE', disponibleEn: { lte: ahora }, OR: [{ expiraEn: { lte: ahora } }, { intentos: { gte: 5 } }] },
        data: { estado: 'FALLIDO' },
      });
      const [bloqueo] = await tx.$queryRaw<{ adquirido: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(2308) AS adquirido
      `;
      if (!bloqueo.adquirido) return null;
      const iniciados = await tx.envioNotificacion.count({
        where: { fechaLocal: LIMA.format(ahora), intentos: { gt: 0 } },
      });
      const candidato = await tx.envioNotificacion.findFirst({
        where: { estado: 'PENDIENTE', intentos: { lt: 5 }, disponibleEn: { lte: ahora }, expiraEn: { gt: ahora }, ...(iniciados >= 100 && { intentos: { gt: 0, lt: 5 } }) },
        orderBy: [{ disponibleEn: 'asc' }, { id: 'asc' }],
      });
      if (!candidato) return null;
      const { count } = await tx.envioNotificacion.updateMany({
        where: { id: candidato.id, estado: 'PENDIENTE', intentos: candidato.intentos, disponibleEn: { lte: ahora } },
        data: { intentos: { increment: 1 }, disponibleEn: new Date(ahora.getTime() + MINUTO) },
      });
      if (!count) return null;
      const cuenta = await tx.usuario.findFirst({ where: {
        id: candidato.usuarioId, email: candidato.destinatario, activo: true, rol: candidato.rol,
        empresaId: candidato.empresaId, trabajadorId: candidato.trabajadorId,
        ...(candidato.rol === 'TRABAJADOR' && { trabajador: { estadoGeneral: 'ACTIVO' } }),
      }, select: { id: true } });
      return { ...candidato, intentos: candidato.intentos + 1, elegible: cuenta !== null };
    });
    if (!lote) return;
    const resultado = lote.elegible ? await this.enviar(lote) : 'OMITIDO';
    const espera = ESPERAS[lote.intentos - 1];
    const disponibleEn = new Date(ahora.getTime() + (espera ?? 0));
    const estado = resultado === 'REINTENTAR'
      ? (espera && disponibleEn < lote.expiraEn ? 'PENDIENTE' : 'FALLIDO')
      : resultado;
    await this.prisma.withRlsContext(CONTEXTO_NOTIFICACIONES, (tx: Prisma.TransactionClient) =>
      tx.envioNotificacion.updateMany({
        where: { id: lote.id, estado: 'PENDIENTE', intentos: lote.intentos },
        data: { estado, disponibleEn },
      }));
  }

  private async enviar(lote: EnvioNotificacion) {
    try {
      const respuesta = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.resendApiKey}`, 'Content-Type': 'application/json',
          'Idempotency-Key': `vencimientos/${lote.id}`,
        },
        body: JSON.stringify({ from: lote.remitente, to: [lote.destinatario], subject: lote.asunto, text: lote.cuerpo }),
        signal: AbortSignal.timeout(10_000),
      });
      await respuesta.body?.cancel();
      if (respuesta.ok) return 'ENVIADO';
      return respuesta.status >= 500 || [408, 409, 429].includes(respuesta.status) ? 'REINTENTAR' : 'FALLIDO';
    } catch {
      return 'REINTENTAR';
    }
  }

  private fecha(valor: Date | null) {
    return valor?.toISOString().slice(0, 10) ?? 'sin fecha registrada';
  }
}
