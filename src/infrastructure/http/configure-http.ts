import { INestApplication, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpErrorFilter } from '../../common/filters/http-error.filter';

export function configureHttp(
  app: INestApplication,
  swaggerEnabled: boolean,
): void {
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter(app.get(HttpAdapterHost)));

  if (swaggerEnabled) {
    const config = new DocumentBuilder()
      .setTitle('ISKAN Backend')
      .setVersion('0.1.0')
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token from login or refresh.',
      })
      .build();

    SwaggerModule.setup(
      'docs',
      app,
      () => SwaggerModule.createDocument(app, config),
      {
        jsonDocumentUrl: 'docs-json',
      },
    );
  }
}
