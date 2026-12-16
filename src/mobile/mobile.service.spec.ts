import { EstadoSemaforo } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MobileService } from './mobile.service';

it('devuelve una evidencia por tipo y conserva cada tipo vencido sin renovación', async () => {
  const licencia = { documentoTipoId: 'licencia', documentoTipo: { nombre: 'Licencia' } };
  const medico = { documentoTipoId: 'medico', documentoTipo: { nombre: 'Examen médico' } };
  const curso = { documentoTipoId: 'curso', documentoTipo: { nombre: 'Curso' } };
  const vencida = new Date('2025-08-01');
  const vigente = new Date('2027-08-01');
  const documento = {
    findMany: jest.fn().mockResolvedValue([
      { ...licencia, estadoSemaforo: EstadoSemaforo.VERDE, fechaVencimiento: vigente },
      { ...medico, estadoSemaforo: EstadoSemaforo.AMARILLO, fechaVencimiento: vencida },
      { ...licencia, estadoSemaforo: EstadoSemaforo.ROJO, fechaVencimiento: vencida },
      { ...medico, estadoSemaforo: EstadoSemaforo.VERDE, fechaVencimiento: vigente },
      { ...curso, estadoSemaforo: EstadoSemaforo.ROJO, fechaVencimiento: vencida },
    ]),
  };
  const tx = { documento, trabajador: { findUnique: async () => ({ nombres: 'Ana María' }) },
    trabajadorEstadoContexto: { findMany: async () => [] } };
  const prisma = { withRlsContext: jest.fn((_actor, fn: (cliente: typeof tx) => unknown) => fn(tx)) };
  const servicio = new MobileService(prisma as unknown as PrismaService);
  expect((await servicio.obtenerMiEstado('titular')).documentos).toEqual([
    { documentoTipo: 'Curso', estadoSemaforo: 'ROJO', fechaVencimiento: vencida },
    { documentoTipo: 'Licencia', estadoSemaforo: 'VERDE', fechaVencimiento: vigente },
    { documentoTipo: 'Examen médico', estadoSemaforo: 'VERDE', fechaVencimiento: vigente },
  ]);
});
