import { Injectable } from '@nestjs/common';
import type { UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserRow } from './user.schema.js';

const USER_COLUMNS = {
  id: true,
  email: true,
  role: true,
  status: true,
  fullName: true,
  phone: true,
  createdAt: true,
} as const;

export interface NewUser {
  email: string;
  passwordHash: string;
  role: UserRole;
  fullName: string;
}

/** Queries on `users`. Only sign-in reads `password_hash`. */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Throws Prisma's P2002 when the email is taken. */
  create(data: NewUser): Promise<UserRow> {
    return this.prisma.user.create({ data, select: USER_COLUMNS });
  }
}
