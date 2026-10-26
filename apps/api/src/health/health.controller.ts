import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly db: PrismaService) {}
  @Get('live') live() {
    return { status: 'ok' };
  }
  @Get('ready') async ready() {
    try {
      const migrations = await this.db.$queryRaw<Array<{ migration_name: string }>>`
        SELECT migration_name FROM "_prisma_migrations"
        WHERE migration_name = '202610240001_init' AND finished_at IS NOT NULL AND rolled_back_at IS NULL`;
      if (!migrations.length) throw new Error('Migration missing');
      await this.db.user.count();
      await this.db.video.count();
      await this.db.storageDeletionJob.count();
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('Database not ready');
    }
  }
}
