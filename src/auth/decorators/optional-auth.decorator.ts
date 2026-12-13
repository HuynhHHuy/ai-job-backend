import { SetMetadata } from '@nestjs/common';

export const IS_OPTIONAL_AUTH = 'auth:isOptionalAuth';

/**
 * Allows callers without an `Authorization` header as guests, while still
 * verifying any supplied token and answering `401 UNAUTHENTICATED` when it is
 * invalid (api-spec.md section 1.2, OQ-24).
 */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH, true);
