/** Unique throwaway accounts; global-teardown deletes everything with this prefix. */
export const E2E_EMAIL_PREFIX = 'e2e-poshan-'

export function uniqueEmail(): string {
  return `${E2E_EMAIL_PREFIX}${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
}
