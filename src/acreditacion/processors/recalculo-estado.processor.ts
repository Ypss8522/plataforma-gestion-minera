import { CorreosNotificacionesService } from '../../notificaciones/correos-notificaciones.service';
import { Process, Processor } from '@nestjs/bull';
import { Logger } from '@nestjs/common';
import { Job } from 'bull';
import {
  QUEUE_RECALCULO_ESTADO,
  JOB_RECALCULO_DIARIO,
  JOB_RECALCULO_TRABAJADOR,
} from '../constants/recalculo.constants';
import { RecalculoEstadoService } from '../services/recalculo-estado.service';

@Processor(QUEUE_RECALCULO_ESTADO)
export class RecalculoEstadoProcessor {
  private readonly logger = new Logger(RecalculoEstadoProcessor.name);

  constructor(
    private readonly recalculoService: RecalculoEstadoService,
    private readonly correos: CorreosNotificacionesService,
  ) {}

  @Process(JOB_RECALCULO_DIARIO)
  async procesarRecalculoDiario(job: Job) {
    this.logger.log(`[Bull Worker] Ejecutando job diario de recálculo (Job ID: ${job.id})`);
    const resultado = await this.recalculoService.recalcularTodosLosTrabajadores();
    this.logger.log(`[Bull Worker] Job diario completado: ${JSON.stringify(resultado)}`);
    await this.correos.recuperarPendientes();
    return resultado;
  }

  @Process(JOB_RECALCULO_TRABAJADOR)
  async procesarRecalculoTrabajador(job: Job<{ trabajadorId: string }>) {
    this.logger.log(`[Bull Worker] Ejecutando recálculo individual (Job ID: ${job.id})`);
    try {
      return await this.recalculoService.recalcularTrabajador(job.data.trabajadorId);
    } catch {
      const mensaje = 'Falló el recálculo individual de acreditación.';
      this.logger.error(mensaje);
      throw new Error(mensaje);
    }
  }
}
