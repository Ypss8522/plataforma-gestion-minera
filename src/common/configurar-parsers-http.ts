import { NestExpressApplication } from '@nestjs/platform-express';
import { json, NextFunction, Request, Response, urlencoded } from 'express';
import { RUTA_DOCUMENTOS } from '../acreditacion/constants/documentos.constants';

// Coincide con la ruta de Express, que admite barra final y diferencias de mayúsculas.
const rutaCarga = new RegExp(`^${RUTA_DOCUMENTOS}/?$`, 'i');

export function configurarParsersHttp(app: NestExpressApplication) {
  const leerJson = json();
  const leerFormulario = urlencoded({ extended: true });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'POST' && rutaCarga.test(req.path)) return next();
    leerJson(req, res, (error?: unknown) => {
      if (error) return next(error);
      leerFormulario(req, res, next);
    });
  });
}
