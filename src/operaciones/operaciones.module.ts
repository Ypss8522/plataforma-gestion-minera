import { Module } from '@nestjs/common';
import { OperacionesController } from './operaciones.controller';
import { OperacionesService } from './operaciones.service';
import { VencimientosProgramacionService } from './vencimientos-programacion.service';

import { ConvoyesController } from './convoyes.controller';
import { ConvoyesService } from './convoyes.service';

@Module({
  controllers: [OperacionesController, ConvoyesController],
  providers: [OperacionesService, ConvoyesService, VencimientosProgramacionService],
})
export class OperacionesModule {}
