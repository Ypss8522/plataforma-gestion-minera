import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, NextFunction, Request, Response } from 'express';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.use(helmet());

  // La carga usa JSON con Base64. Se amplía el límite solo para este POST.
  const documentoJson = json({ limit: '14mb' });
  app.use('/api/v1/documentos', (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'POST' && req.path === '/') {
      return documentoJson(req, res, next);
    }
    next();
  });

  const panelCompilado = join(__dirname, 'panel');
  const panelFuente = join(__dirname, '..', 'src', 'panel');
  const directorioPanel = process.env.NODE_ENV !== 'production' && existsSync(panelFuente)
    ? panelFuente
    : panelCompilado;
  app.useStaticAssets(directorioPanel, { prefix: '/panel/' });

  app.enableCors({
    origin: process.env.CORS_ORIGINS?.split(',') ?? ['http://localhost:3001'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
