import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { userSchema, type UserResponse } from './user.schema.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Every role: the frontend builds its menu from `role` (AUTH-05). */
  @Get()
  @ApiOkResponse({ standardSchema: userSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  getMe(@CurrentUser() user: AuthUser): Promise<UserResponse> {
    return this.users.getMe(user.id);
  }
}
