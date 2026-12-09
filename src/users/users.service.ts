import { Injectable } from '@nestjs/common';
import { AuthErrors } from '../auth/auth.errors.js';
import { toUserResponse, type UserResponse } from './user.schema.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  /**
   * The signed-in user (AUTH-05). Users are never deleted (erd.md section 4),
   * so a missing row means a token for an account that no longer exists.
   */
  async getMe(userId: string): Promise<UserResponse> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw AuthErrors.unauthenticated();
    }
    return toUserResponse(user);
  }
}
