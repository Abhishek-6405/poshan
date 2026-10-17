/** Unique throwaway accounts; global-teardown deletes everything with this prefix. */
import { LEGAL_DOCUMENT_VERSION } from "@poshan/shared";

export const E2E_EMAIL_PREFIX = "e2e-poshan-";
export const REQUIRED_SIGNUP_CONSENT = {
  legalAccepted: true,
  legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
  ageGuardianConsent: true,
} as const;

export function uniqueEmail(): string {
  return `${E2E_EMAIL_PREFIX}${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}
