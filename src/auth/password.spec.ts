import { hashPassword, verifyPassword } from './password.js';

describe('password', () => {
  it('hashes with argon2id and verifies the same password only', async () => {
    const hash = await hashPassword('matkhau123');

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('matkhau123');
    await expect(verifyPassword(hash, 'matkhau123')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'matkhau124')).resolves.toBe(false);
  });

  it('salts each hash', async () => {
    const [a, b] = await Promise.all([
      hashPassword('matkhau123'),
      hashPassword('matkhau123'),
    ]);
    expect(a).not.toBe(b);
  });
});
