/**
 * Auth request/response schemas and password rules shared by web + API.
 */

import { z } from "zod";
import {
  CompanionSchema,
  GoalSchema,
  MacroTargetSchema,
  ProfileSchema,
  SettingsSchema,
} from "./profile";

export const PASSWORD_MIN_LENGTH = 8 as const;
export const LEGAL_DOCUMENT_VERSION = "draft-2026-10-14-v1" as const;

export const PasswordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  );

export const EmailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address")
  .transform((value) => value.toLowerCase());

/** E.164 phone, e.g. +919876543210 */
export const PhoneE164Schema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Enter a valid phone number with country code");

export const RegisterRequestSchema = z.object({
  email: EmailSchema,
  password: PasswordSchema,
  displayName: z.string().trim().min(1).max(80).optional(),
  legalAccepted: z.literal(true, {
    errorMap: () => ({
      message: "Please agree to the Terms and Privacy Policy.",
    }),
  }),
  legalDocumentVersion: z.literal(LEGAL_DOCUMENT_VERSION),
  ageGuardianConsent: z.literal(true, {
    errorMap: () => ({
      message: "Please confirm the age and parent/guardian agreement.",
    }),
  }),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: EmailSchema,
  password: z.string().min(1, "Password is required"),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const GoogleLoginRequestSchema = z.object({
  idToken: z.string().min(1, "Google ID token is required"),
});
export type GoogleLoginRequest = z.infer<typeof GoogleLoginRequestSchema>;

export const OtpRequestSchema = z.object({
  phoneE164: PhoneE164Schema,
});
export type OtpRequest = z.infer<typeof OtpRequestSchema>;

export const OtpVerifyRequestSchema = z.object({
  phoneE164: PhoneE164Schema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
});
export type OtpVerifyRequest = z.infer<typeof OtpVerifyRequestSchema>;

export const AuthUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email().nullable(),
  phoneE164: z.string().nullable(),
  authProvider: z.enum(["EMAIL", "GOOGLE", "PHONE"]),
  displayName: z.string().nullable(),
  gentleMode: z.boolean(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const AuthTokensResponseSchema = z.object({
  user: AuthUserSchema,
  accessToken: z.string(),
  /** Refresh token is only returned in JSON for non-cookie clients; web uses httpOnly cookie. */
  refreshToken: z.string().optional(),
});
export type AuthTokensResponse = z.infer<typeof AuthTokensResponseSchema>;

export const MeResponseSchema = z.object({
  user: AuthUserSchema,
  profile: ProfileSchema.nullable(),
  settings: SettingsSchema,
  onboardingCompleted: z.boolean(),
  consentHealthAt: z.string().nullable(),
  activeGoal: GoalSchema.nullable(),
  currentTarget: MacroTargetSchema.nullable(),
  latestWeightKg: z.number().nullable(),
  companion: CompanionSchema.nullable(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const OtpRequestResponseSchema = z.object({
  ok: z.literal(true),
  expiresInSec: z.number().int().positive(),
});
export type OtpRequestResponse = z.infer<typeof OtpRequestResponseSchema>;
