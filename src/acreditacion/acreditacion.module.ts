import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { NotificacionesInternasController } from './notificaciones-internas.controller';
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { AcreditacionController } from './acreditacion.controller';
import { AcreditacionService } from './acreditacion.service';
import { DocumentosLecturaController } from './documentos-lectura.controller';
import { DocumentosLecturaService } from './documentos-lectura.service';
import { MatrizCumplimientoController } from './matriz-cumplimiento.controller';
import { MatrizCumplimientoService } from './matriz-cumplimiento.service';
import { CandidatoCargoController } from './candidato-cargo.controller';
import { RecalculoEstadoService } from './services/recalculo-estado.service';
import { RecalculoEstadoProcessor } from './processors/recalculo-estado.processor';
import { RecalculoScheduler } from './schedulers/recalculo.scheduler';
import { QUEUE_RECALCULO_ESTADO } from './constants/recalculo.constants';
import { TrabajadoresController } from './trabajadores/trabajadores.controller';
import { TrabajadoresService } from './trabajadores/trabajadores.service';
import { MatrizConfigController } from './matriz-config/matriz-config.controller';
import { MatrizConfigService } from './matriz-config/matriz-config.service';

@Module({
  imports: [
    NotificacionesModule,
    BullModule.registerQueue({
      name: QUEUE_RECALCULO_ESTADO,
    }),
  ],
  controllers: [
    NotificacionesInternasController,
    AcreditacionController,
    DocumentosLecturaController,
    MatrizCumplimientoController,
    CandidatoCargoController,
    TrabajadoresController,
    MatrizConfigController,
  ],
  providers: [
    AcreditacionService,
    DocumentosLecturaService,
    MatrizCumplimientoService,
    RecalculoEstadoService,
    RecalculoEstadoProcessor,
    RecalculoScheduler,
    TrabajadoresService,
    MatrizConfigService,
  ],
  exports: [
    BullModule,
    AcreditacionService,
    DocumentosLecturaService,
    MatrizCumplimientoService,
    RecalculoEstadoService,
    RecalculoScheduler,
    MatrizConfigService,
  ],
})
export class AcreditacionModule {}
