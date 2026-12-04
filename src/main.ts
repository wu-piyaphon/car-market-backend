import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Number of reverse proxies in front of the app. Without it every request
  // behind a proxy has the proxy's address and shares one rate-limit bucket.
  const trustedProxies = Number(process.env.TRUST_PROXY);
  if (Number.isInteger(trustedProxies) && trustedProxies > 0) {
    app.set('trust proxy', trustedProxies);
  }

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: [
      'http://localhost:3000',
      'http://localhost:5173',
      'https://car-market-admin-web.vercel.app',
      'https://car-market-client-web.vercel.app',
      'https://goodcarmarket.com',
      'https://www.goodcarmarket.com',
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
