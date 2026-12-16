import {
  BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor, PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { json, Request, Response, urlencoded } from 'express';
import { LIMITE_CUERPO_DOCUMENTO_BYTES } from './constants/documentos.constants';

@Injectable()
export class ParsearCargaDocumentoInterceptor implements NestInterceptor {
  private readonly leerJson = json({ limit: LIMITE_CUERPO_DOCUMENTO_BYTES });
  private readonly leerFormulario = urlencoded({ extended: true });

  async intercept(contexto: ExecutionContext, siguiente: CallHandler) {
    const http = contexto.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    if (Number(req.headers['content-length']) > LIMITE_CUERPO_DOCUMENTO_BYTES) {
      res.setHeader('Connection', 'close');
      throw this.cuerpoExcedido();
    }

    await new Promise<void>((resolve, reject) => {
      const terminar = (error?: { status?: number }) => {
        if (!error) return resolve();
        if (error.status === 413) return reject(this.cuerpoExcedido());
        if (error.status === 415) return reject(new UnsupportedMediaTypeException('Formato de cuerpo no admitido.'));
        reject(new BadRequestException('No se pudo leer el cuerpo de la solicitud.'));
      };

      this.leerJson(req, res, (error) => {
        if (error) return terminar(error);
        this.leerFormulario(req, res, terminar);
      });
    });

    return siguiente.handle();
  }

  private cuerpoExcedido() {
    return new PayloadTooLargeException({
      error: {
        code: 'CUERPO_DOCUMENTO_MUY_GRANDE',
        message: 'El cuerpo de la solicitud excede el límite. Envía un JSON con un archivo de hasta 10 MiB.',
      },
    });
  }
}
