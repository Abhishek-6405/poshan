import { resolveE2eAuthLimit } from './auth.controller';

describe('E2E auth rate limit', () => {
  it('uses the configured limit only in the test environment', () => {
    expect(
      resolveE2eAuthLimit({ NODE_ENV: 'test', E2E_AUTH_LIMIT: '100' }),
    ).toBe(100);
    expect(
      resolveE2eAuthLimit({ NODE_ENV: 'development', E2E_AUTH_LIMIT: '100' }),
    ).toBeUndefined();
  });

  it('rejects the override in production', () => {
    expect(() =>
      resolveE2eAuthLimit({ NODE_ENV: 'production', E2E_AUTH_LIMIT: '100' }),
    ).toThrow('E2E_AUTH_LIMIT is not allowed in production.');
  });

  it('rejects invalid test limits', () => {
    expect(() =>
      resolveE2eAuthLimit({ NODE_ENV: 'test', E2E_AUTH_LIMIT: '0' }),
    ).toThrow('E2E_AUTH_LIMIT must be a positive integer.');
  });

  it('leaves production defaults unchanged when no override is configured', () => {
    expect(resolveE2eAuthLimit({ NODE_ENV: 'production' })).toBeUndefined();
  });
});
