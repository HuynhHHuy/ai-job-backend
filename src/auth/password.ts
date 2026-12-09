import argon2 from 'argon2';

/**
 * Password hashing for users.password_hash: argon2id (AUTH-01 AC4, NFR-06)
 * with the library's defaults (64 MiB, 3 passes, 4 lanes). The hash carries
 * its own parameters, so changing them later still verifies old hashes.
 */
export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  return argon2.verify(hash, password);
}
