import { EstadoSemaforo } from '@prisma/client';

export const PRIORIDAD_EVIDENCIA = {
  [EstadoSemaforo.ROJO]: 1,
  [EstadoSemaforo.AMARILLO]: 2,
  [EstadoSemaforo.VERDE]: 3,
} satisfies Record<EstadoSemaforo, number>;

export const PRIORIDAD_EVIDENCIA_MAXIMA = Math.max(...Object.values(PRIORIDAD_EVIDENCIA));
