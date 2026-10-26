import { Module } from '@nestjs/common';
import { PrismaService } from './database/prisma.service';
import { HealthController } from './health/health.controller';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { PasswordService } from './auth/password.service';
import { JwtGuard, OptionalJwtGuard, OriginGuard } from './auth/guards';
import { CoursesService } from './courses/courses.service';
import { CoursesController } from './courses/courses.controller';
import { DashboardService } from './dashboard/dashboard.service';
import { DashboardController } from './dashboard/dashboard.controller';
import { StorageService } from './storage/storage.service';
import { VideosService } from './videos/videos.service';
import { VideosController } from './videos/videos.controller';
import { StorageCleanupService } from './jobs/storage-cleanup.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_SECRET,
        signOptions: { expiresIn: '15m', algorithm: 'HS256' },
      }),
    }),
    ThrottlerModule.forRootAsync({
      useFactory: () => [{ ttl: 60_000, limit: Number(process.env.AUTH_RATE_LIMIT ?? 10) }],
    }),
  ],
  providers: [
    PrismaService,
    AuthService,
    PasswordService,
    JwtGuard,
    OptionalJwtGuard,
    CoursesService,
    DashboardService,
    StorageService,
    VideosService,
    StorageCleanupService,
    { provide: APP_GUARD, useClass: OriginGuard },
  ],
  controllers: [
    HealthController,
    AuthController,
    CoursesController,
    DashboardController,
    VideosController,
  ],
})
export class AppModule {}
