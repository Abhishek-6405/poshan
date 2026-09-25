/**
 * SMS / OTP delivery interface.
 * Swap the stub for Msg91OtpProvider when MSG91 credentials are ready.
 */
export type SendOtpInput = {
  phoneE164: string;
  code: string;
};

export interface OtpProvider {
  readonly name: string;
  sendOtp(input: SendOtpInput): Promise<void>;
}

export const OTP_PROVIDER = Symbol('OTP_PROVIDER');
