import { resolveRequestId } from './request-id.js';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

describe('resolveRequestId', () => {
  it('reuses a well-formed incoming id', () => {
    expect(resolveRequestId('abc.123_X-y')).toBe('abc.123_X-y');
    expect(resolveRequestId('a'.repeat(128))).toBe('a'.repeat(128));
  });

  it('uses the first value when the header is repeated', () => {
    expect(resolveRequestId(['first', 'second'])).toBe('first');
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too long', 'a'.repeat(129)],
    ['with spaces', 'bad id'],
    ['with a newline', 'id\nInjected: 1'],
  ])('generates a ULID when the incoming id is %s', (_, incoming) => {
    expect(resolveRequestId(incoming)).toMatch(ULID);
  });
});
