import 'reflect-metadata';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { validateEnv } from './config/env';
config({
  path: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')],
  quiet: true,
});
async function main() {
  validateEnv(process.env);
  const app = configureApp(await NestFactory.create(AppModule, { bodyParser: false }));
  app.enableShutdownHooks();
  if (process.env.API_DOCS_ENABLED === 'true') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Open Courses API')
        .setVersion('0.1.0')
        .addCookieAuth('access_token')
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document);
  }
  await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'API startup failed');
  process.exitCode = 1;
});
