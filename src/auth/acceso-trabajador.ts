import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';

export const SIN_CORREO = 'sin-correo';
const DOMINIO_USUARIO = '@cuentas.invalid';

export function correoDeIngreso(identificador: string) {
  const valor = identificador.trim();
  return /^trab-[0-9a-f]{10}$/i.test(valor) ? valor.toLowerCase() + DOMINIO_USUARIO : valor;
}

export function generarCodigoAcceso() {
  const codigo = randomBytes(18).toString('base64url');
  const vence = new Date(Date.now() + 30 * 60_000);
  return { codigo, vence, campos: { accesoHash: hashCodigo(codigo), accesoVence: vence } };
}

export function hashCodigo(codigo: string) {
  return createHash('sha256').update(codigo).digest('hex');
}

export function prepararCuentaTrabajador(trabajadorId: string, empresaId: string, correoAcceso: string) {
  const usuario = correoAcceso === SIN_CORREO
    ? 'trab-' + randomBytes(5).toString('hex')
    : correoAcceso.trim().toLowerCase();
  const acceso = generarCodigoAcceso();
  const datos = {
    trabajadorId, empresaId, email: correoDeIngreso(usuario), rol: 'TRABAJADOR',
    passwordHash: '!PENDIENTE', ...acceso.campos,
  } satisfies Prisma.UsuarioCreateManyInput;
  return { datos, entrega: { usuario, codigo: acceso.codigo, vence: acceso.vence } };
}

export function usuarioParaIngreso(correo: string) {
  return correo.endsWith(DOMINIO_USUARIO) ? correo.slice(0, -DOMINIO_USUARIO.length) : correo;
}

export function entradaAuditoriaAcceso(accion: string, actorId?: string, cuentaId?: string) {
  return { accion, entidad: 'cuenta_trabajador', usuarioId: actorId, entidadId: cuentaId };
}
