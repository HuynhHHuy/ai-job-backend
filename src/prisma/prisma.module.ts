import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Import in each feature module whose repositories query the database. */
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
