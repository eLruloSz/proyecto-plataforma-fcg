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
  // Prefijo de las rutas. En el hosting (cPanel) la app está publicada en /api;
  // si el servidor ya le quita ese /api a las peticiones, se define API_PREFIX=/
  const prefijo = process.env.API_PREFIX === '/' ? '' : (process.env.API_PREFIX ?? 'api');
  app.setGlobalPrefix(prefijo);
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
  // Documentación de la API (/api/docs): solo en desarrollo. En producción
  // (NODE_ENV=production, como en cPanel y en el Dockerfile) no se publica,
  // salvo que se defina API_DOCS=true.
  const conDocs = process.env.API_DOCS === 'true' || process.env.NODE_ENV !== 'production';
  if (conDocs) SwaggerModule.setup(prefijo ? `${prefijo}/docs` : 'docs', app, SwaggerModule.createDocument(app, config));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`API en http://localhost:${port}/api  ·  documentación en /api/docs`);
}
bootstrap();
