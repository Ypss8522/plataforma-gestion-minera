import { Module } from '@nestjs/common';
import { OperacionesController } from './operaciones.controller';
import { OperacionesService } from './operaciones.service';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

@Module({
  controllers: [OperacionesController],
  providers: [OperacionesService, VencimientosProgramacionService],
})
export class OperacionesModule {}
