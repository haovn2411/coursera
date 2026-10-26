import { INestApplication, ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { json } from 'express';
import { frontendProxyTrust } from './config/trusted-proxy';
export function configureApp(app: INestApplication) {
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', frontendProxyTrust(process.env.TRUSTED_PROXY_IPS));
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.use(json({ limit: '256kb' }));
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.enableCors({ origin: process.env.APP_ORIGIN, credentials: true });
  return app;
}
