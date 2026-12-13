import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JwtPayload } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { ReportesQueryDto, rangoReportes, ZONA_REPORTES } from './reportes-query.dto';

interface Avance {
  totalTrabajadores: number;
  al100Porciento: number;
  porcentaje100: number;
  totalContextos: number;
  avancePromedio: number;
}

interface Distribucion extends Avance {
  mineraId: string | null;
  minera: string | null;
  cargoId: string | null;
  cargo: string | null;
}

interface LeadTime {
  leadTimePromedioDias: number;
  leadTimeMedianaDias: number;
  leadTimeP90Dias: number;
  muestra: number;
}

const estadisticasLeadTime = Prisma.sql`
  COALESCE(ROUND(AVG(dias), 1), 0)::float8 AS "leadTimePromedioDias",
  COALESCE(ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY dias)::numeric, 1), 0)::float8 AS "leadTimeMedianaDias",
  COALESCE(ROUND(percentile_cont(0.9) WITHIN GROUP (ORDER BY dias)::numeric, 1), 0)::float8 AS "leadTimeP90Dias",
  COUNT(*)::int AS muestra
`;

@Injectable()
export class GerenciaService {
  constructor(private readonly prisma: PrismaService) {}

  async reportePersonal100(filtros: ReportesQueryDto, actor: JwtPayload) {
    const rango = rangoReportes(filtros);
    const { contextos, inicio, fin } = this.consultaBase(filtros, rango);
    return this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
      const distribucion = await tx.$queryRaw<Distribucion[]>(Prisma.sql`
        WITH contextos AS (${contextos})
        SELECT m.id AS "mineraId", m.nombre AS minera, c.id AS "cargoId", c.nombre AS cargo,
               COUNT(DISTINCT ctx.trabajador_id)::int AS "totalTrabajadores",
               COUNT(DISTINCT ctx.trabajador_id) FILTER (WHERE h.es_100_porciento)::int AS "al100Porciento",
               COALESCE(ROUND(100.0 * COUNT(DISTINCT ctx.trabajador_id) FILTER (WHERE h.es_100_porciento)
                 / NULLIF(COUNT(DISTINCT ctx.trabajador_id), 0), 1), 0)::float8 AS "porcentaje100",
               COUNT(*)::int AS "totalContextos",
               COALESCE(ROUND(AVG(h.porcentaje_avance), 1), 0)::float8 AS "avancePromedio"
        FROM contextos ctx
        JOIN minera m ON m.id = ctx.minera_id
        JOIN cargo c ON c.id = ctx.cargo_id
        JOIN LATERAL (
          SELECT es_100_porciento, porcentaje_avance
          FROM estado_contexto_historial
          WHERE contexto_id = ctx.id AND registrado_en < ${fin}
          ORDER BY registrado_en DESC, id DESC
          LIMIT 1
        ) h ON true
        GROUP BY GROUPING SETS ((), (m.id, m.nombre), (c.id, c.nombre), (m.id, m.nombre, c.id, c.nombre))
        ORDER BY minera, cargo, "mineraId", "cargoId"
      `);

      // La tendencia suma cambios diarios para evitar expandir cada contexto a todo el calendario.
      const tendenciaHistorica = await tx.$queryRaw<(Avance & { fecha: string })[]>(Prisma.sql`
        WITH contextos AS (${contextos}),
        eventos AS (
          SELECT ctx.trabajador_id, ctx.id AS contexto_id, ${rango.desde}::date AS fecha, base.*
          FROM contextos ctx
          JOIN LATERAL (
            SELECT id, registrado_en, es_100_porciento, porcentaje_avance
            FROM estado_contexto_historial
            WHERE contexto_id = ctx.id AND registrado_en < ${inicio}
            ORDER BY registrado_en DESC, id DESC
            LIMIT 1
          ) base ON true
          UNION ALL
          SELECT ctx.trabajador_id, ctx.id, (h.registrado_en AT TIME ZONE ${ZONA_REPORTES})::date,
                 h.id, h.registrado_en, h.es_100_porciento, h.porcentaje_avance
          FROM contextos ctx
          JOIN estado_contexto_historial h ON h.contexto_id = ctx.id
          WHERE h.registrado_en >= ${inicio} AND h.registrado_en < ${fin}
        ),
        cierres AS (
          SELECT DISTINCT ON (contexto_id, fecha)
                 trabajador_id, contexto_id, fecha, es_100_porciento, porcentaje_avance
          FROM eventos
          ORDER BY contexto_id, fecha, registrado_en DESC, id DESC
        ),
        cambios AS (
          SELECT trabajador_id, fecha,
                 (row_number() OVER w = 1)::int AS contexto_nuevo,
                 es_100_porciento::int - lag(es_100_porciento::int, 1, 0) OVER w AS cambio_100,
                 porcentaje_avance - lag(porcentaje_avance, 1, 0::numeric) OVER w AS cambio_avance
          FROM cierres WINDOW w AS (PARTITION BY contexto_id ORDER BY fecha)
        ),
        trabajadores_dia AS (
          SELECT trabajador_id, fecha, sum(contexto_nuevo) AS nuevos, sum(cambio_avance) AS avance,
                 (sum(sum(cambio_100)) OVER w > 0)::int AS habilitado,
                 (row_number() OVER w = 1)::int AS trabajador_nuevo
          FROM cambios GROUP BY trabajador_id, fecha
          WINDOW w AS (PARTITION BY trabajador_id ORDER BY fecha)
        ),
        cambios_trabajador AS (
          SELECT *, habilitado - lag(habilitado, 1, 0) OVER (PARTITION BY trabajador_id ORDER BY fecha) AS cambio
          FROM trabajadores_dia
        ),
        totales_dia AS (
          SELECT fecha, sum(trabajador_nuevo) AS trabajadores, sum(cambio) AS habilitados,
                 sum(nuevos) AS contextos, sum(avance) AS avance
          FROM cambios_trabajador GROUP BY fecha
        ),
        acumulados AS (
          SELECT d.fecha, sum(t.trabajadores) OVER w AS trabajadores, sum(t.habilitados) OVER w AS habilitados,
                 sum(t.contextos) OVER w AS contextos, sum(t.avance) OVER w AS avance
          FROM generate_series(0, ${rango.hasta}::date - ${rango.desde}::date) AS dias(n)
          CROSS JOIN LATERAL (SELECT ${rango.desde}::date + dias.n AS fecha) d
          LEFT JOIN totales_dia t USING (fecha)
          WINDOW w AS (ORDER BY d.fecha)
        )
        SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, trabajadores::int AS "totalTrabajadores",
               habilitados::int AS "al100Porciento",
               ROUND(100.0 * habilitados / trabajadores, 1)::float8 AS "porcentaje100",
               contextos::int AS "totalContextos", ROUND(avance / contextos, 1)::float8 AS "avancePromedio"
        FROM acumulados
        WHERE trabajadores > 0
        ORDER BY fecha
      `);

      const { totalTrabajadores, al100Porciento, porcentaje100, totalContextos, avancePromedio } =
        distribucion.find((fila) => fila.mineraId === null && fila.cargoId === null)!;
      return {
        rango,
        resumen: { totalTrabajadores, al100Porciento, porcentaje100, totalContextos, avancePromedio },
        distribucionPorMinera: distribucion.filter((fila) => fila.mineraId && !fila.cargoId)
          .map(({ mineraId, minera, totalTrabajadores, al100Porciento, porcentaje100, avancePromedio }) => ({
            mineraId, minera, total: totalTrabajadores, al100: al100Porciento, porcentaje: porcentaje100, avancePromedio,
          })),
        distribucionPorCargo: distribucion.filter((fila) => !fila.mineraId && fila.cargoId)
          .map(({ cargoId, cargo, totalTrabajadores, al100Porciento, porcentaje100, avancePromedio }) => ({
            cargoId, cargo, total: totalTrabajadores, al100: al100Porciento, porcentaje: porcentaje100, avancePromedio,
          })),
        distribucionPorMineraYCargo: distribucion.filter((fila) => fila.mineraId && fila.cargoId),
        tendenciaHistorica,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async reporteLeadTime(filtros: ReportesQueryDto, actor: JwtPayload) {
    const rango = rangoReportes(filtros);
    const { contextos, inicio, fin } = this.consultaBase(filtros, rango);
    return this.prisma.withRlsContext(actor, async (tx: Prisma.TransactionClient) => {
      const datos = await tx.$queryRaw<(LeadTime & { fecha: string | null })[]>(Prisma.sql`
        WITH contextos AS (${contextos}),
        primeras_habilitaciones AS (
          SELECT ctx.id, t.fecha_ingreso AT TIME ZONE 'UTC' AS ingreso,
                 MIN(h.fecha_habilitacion) AS habilitacion
          FROM contextos ctx
          JOIN trabajador t ON t.id = ctx.trabajador_id
          JOIN estado_contexto_historial h ON h.contexto_id = ctx.id
          WHERE h.es_100_porciento AND h.fecha_habilitacion < ${fin}
            AND h.fecha_habilitacion >= (t.fecha_ingreso AT TIME ZONE 'UTC')
            AND h.fecha_habilitacion <= h.registrado_en
          GROUP BY ctx.id, t.fecha_ingreso
        ),
        muestra AS (
          SELECT (habilitacion AT TIME ZONE ${ZONA_REPORTES})::date AS fecha,
                 ROUND(EXTRACT(EPOCH FROM habilitacion - ingreso) / 86400) AS dias
          FROM primeras_habilitaciones
          WHERE habilitacion >= ${inicio}
        )
        SELECT to_char(fecha, 'YYYY-MM-DD') AS fecha, ${estadisticasLeadTime}
        FROM muestra
        GROUP BY GROUPING SETS ((), (fecha))
        ORDER BY fecha NULLS FIRST
      `);
      const [{ leadTimePromedioDias, leadTimeMedianaDias, leadTimeP90Dias, muestra }, ...serie] = datos;
      return { rango, leadTimePromedioDias, leadTimeMedianaDias, leadTimeP90Dias, muestra, serie };
    });
  }

  private consultaBase(filtros: ReportesQueryDto, rango: ReturnType<typeof rangoReportes>) {
    return {
      contextos: Prisma.sql`
        SELECT id, trabajador_id, minera_id, cargo_id
        FROM trabajador_estado_contexto
        WHERE true
          ${filtros.mineraId ? Prisma.sql`AND minera_id = ${filtros.mineraId}` : Prisma.empty}
          ${filtros.cargoId ? Prisma.sql`AND cargo_id = ${filtros.cargoId}` : Prisma.empty}
      `,
      inicio: Prisma.sql`(${rango.desde}::date::timestamp AT TIME ZONE ${ZONA_REPORTES})`,
      fin: Prisma.sql`((${rango.hasta}::date + 1)::timestamp AT TIME ZONE ${ZONA_REPORTES})`,
    };
  }
}
