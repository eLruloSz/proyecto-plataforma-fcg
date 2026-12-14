import 'reflect-metadata';
import { join } from 'path';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import { aplicarMigraciones } from './common/migraciones';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Hosting sin consola (cPanel): la base se carga y actualiza sola al arrancar.
  // Va antes de listen(): ahí recién se ejecutan los onModuleInit (ej. usuario inicial).
  if (process.env.MIGRAR_AL_INICIAR === 'true') {
    await aplicarMigraciones(
      app.get(DataSource),
      process.env.DB_SCRIPTS_DIR ?? join(process.cwd(), 'db'),
      process.env.MIGRAR_DATOS_DEMO === 'true',
    );
  }

  app.use(helmet());
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );

  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins });

  const config = new DocumentBuilder()
    .setTitle('Beca Carmen Goudie — API')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`API en http://localhost:${port}/api  ·  documentación en /api/docs`);
}
bootstrap();
