import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { configurarParsersHttp } from './common/configurar-parsers-http';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });

  app.use(helmet());
  configurarParsersHttp(app);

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
