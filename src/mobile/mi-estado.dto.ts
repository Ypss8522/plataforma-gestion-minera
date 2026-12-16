import { EstadoSemaforo } from '@prisma/client';

export interface MiEstadoDto {
  trabajador: { nombres: string };
  contextos: {
    minera: { id: string; nombre: string; colorPrimario: string | null };
    cargo: { id: string; nombre: string };
    porcentajeAvance: string;
    es100Porciento: boolean;
  }[];
  documentos: {
    documentoTipo: string;
    estadoSemaforo: EstadoSemaforo;
    fechaVencimiento: Date | null;
  }[];
}
