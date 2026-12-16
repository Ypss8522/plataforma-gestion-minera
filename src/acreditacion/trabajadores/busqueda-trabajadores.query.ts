import { EstadoGeneralTrabajador, EstadoSemaforo, Prisma } from '@prisma/client';
import { PRIORIDAD_EVIDENCIA } from '../utils/evidencia-documental.util';
import { BuscarTrabajadoresDto, normalizarTag } from './trabajadores.dto';

type TrabajadorEncontrado = {
  id: string;
  nombres: string;
  apellidos: string;
  estadoGeneral: EstadoGeneralTrabajador;
  peorEstado: EstadoSemaforo | null;
  documentosAmarillos: number;
  documentosRojos: number;
  estadoActualizadoEn: string | null;
  cargos: string[];
};

type ResultadoBusqueda = { total: number; trabajadores: TrabajadorEncontrado[] };

const opcionesEvidencia = Prisma.join(Object.entries(PRIORIDAD_EVIDENCIA).map(([color, prioridad]) =>
  Prisma.sql`WHEN ${color}::text THEN ${prioridad}::int`), ' ');

function normalizarApellido(apellido: Prisma.Sql) {
  return Prisma.sql`lower(regexp_replace(normalize(${apellido}, NFD), U&'[\\0300-\\036F]', '', 'g'))`;
}

export async function buscarTrabajadoresPorApellido(tx: Prisma.TransactionClient, filtros: BuscarTrabajadoresDto) {
  const { apellido, incluirInactivos, pagina, limite } = filtros;
  const offset = (pagina - 1) * limite;
  const filtroEstado = incluirInactivos ? Prisma.empty : Prisma.sql`AND t.estado_general <> 'INACTIVO'`;
  const [resultado] = await tx.$queryRaw<ResultadoBusqueda[]>`
    WITH coincidencias AS (
      SELECT t.id, t.nombres, t.apellidos, t.estado_general
      FROM trabajador t
      WHERE strpos(${normalizarApellido(Prisma.sql`t.apellidos`)}, ${normalizarApellido(Prisma.sql`${apellido}::text`)}) > 0
        ${filtroEstado}
    ), pagina AS (
      SELECT id, nombres, apellidos, estado_general
      FROM coincidencias
      ORDER BY apellidos, nombres, id
      LIMIT ${limite} OFFSET ${offset}
    ), resumen AS (
      SELECT p.id, p.nombres, p.apellidos, p.estado_general AS "estadoGeneral",
        CASE
          WHEN d.rojos > 0 THEN 'ROJO'
          WHEN d.amarillos > 0 THEN 'AMARILLO'
          WHEN d.total > 0 THEN 'VERDE'
        END AS "peorEstado",
        d.amarillos AS "documentosAmarillos",
        d.rojos AS "documentosRojos",
        d.fecha AS "estadoActualizadoEn",
        ARRAY(
          SELECT tag.nombre FROM trabajador_tag tt JOIN tag ON tag.id = tt.tag_id
          WHERE tt.trabajador_id = p.id
          ORDER BY tag.nombre, tag.id
        ) AS cargos
      FROM pagina p
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS total,
          (COUNT(*) FILTER (WHERE prioridad = ${PRIORIDAD_EVIDENCIA.AMARILLO}))::int AS amarillos,
          (COUNT(*) FILTER (WHERE prioridad = ${PRIORIDAD_EVIDENCIA.ROJO}))::int AS rojos,
          CASE WHEN BOOL_AND(todas_fechadas) THEN MIN(fecha_minima) AT TIME ZONE 'UTC' END AS fecha
        FROM (
          SELECT MAX(CASE estado_semaforo::text ${opcionesEvidencia} END) AS prioridad,
            BOOL_AND(estado_actualizado_en IS NOT NULL) AS todas_fechadas,
            MIN(estado_actualizado_en) AS fecha_minima
          FROM documento actual
          WHERE trabajador_id = p.id
            AND NOT EXISTS (SELECT 1 FROM documento siguiente WHERE siguiente.reemplaza_documento_id = actual.id)
          GROUP BY documento_tipo_id
        ) evidencia_por_tipo
      ) d
    )
    SELECT (SELECT COUNT(*)::int FROM coincidencias) AS total,
      COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.apellidos, r.nombres, r.id), '[]'::jsonb) AS trabajadores
    FROM resumen r
  `;

  const trabajadores = resultado.trabajadores.map(trabajador => {
    const cargosPorNombre = new Map<string, string>();
    for (const cargo of trabajador.cargos) {
      const clave = normalizarTag(cargo);
      if (!cargosPorNombre.has(clave)) cargosPorNombre.set(clave, cargo);
    }
    return {
      ...trabajador,
      estadoActualizadoEn: trabajador.estadoActualizadoEn ? new Date(trabajador.estadoActualizadoEn).toISOString() : null,
      cargos: [...cargosPorNombre.values()],
    };
  });
  return { trabajadores, total: resultado.total, pagina, limite };
}
