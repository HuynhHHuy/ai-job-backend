import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { CvsController } from './cvs.controller.js';
import { CvsRepository } from './cvs.repository.js';
import { CvsService } from './cvs.service.js';

@Module({
  imports: [PrismaModule, RedisModule, StorageModule],
  controllers: [CvsController],
  providers: [CvsService, CvsRepository],
  exports: [CvsRepository],
})
export class CvsModule {}
