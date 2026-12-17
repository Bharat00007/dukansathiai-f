import { api } from '@/api/client';
import type { BusinessType, Session } from '@/types/models';
import { normalizeMobile } from '@/utils/mobile';

export interface RegisterInput {
  ownerName: string;
  mobile: string;
  businessName: string;
  businessType: BusinessType;
  businessAddress: string;
  password: string;
}

export type OtpPurpose = 'register' | 'login' | 'reset';

export interface OtpChallenge {
  otpSessionId: string;
  length: number;
  expiresAt: string;
  resendAfter: string;
  /** Present only when the backend runs in development with OTP auto-fill on. */
  devOtp?: string;
}

export interface OtpRequired {
  otpRequired: true;
  purpose: OtpPurpose;
  mobile: string;
  otp: OtpChallenge;
}

export type LoginResult = Session | OtpRequired;

export const isOtpRequired = (r: LoginResult): r is OtpRequired => 'otpRequired' in r && r.otpRequired;

export const authService = {
  login: (mobile: string, password: string) => api<LoginResult>('POST', '/auth/login', { mobile: normalizeMobile(mobile), password }),
  register: (input: RegisterInput) => api<OtpRequired>('POST', '/auth/register', { ...input, mobile: normalizeMobile(input.mobile) }),
  requestResetOtp: (mobile: string) => api<OtpRequired>('POST', '/auth/send-otp', { mobile: normalizeMobile(mobile), purpose: 'reset' }),
  resendOtp: (otpSessionId: string) => api<{ otp: OtpChallenge }>('POST', '/auth/send-otp', { otpSessionId }),
  verifyOtp: (otpSessionId: string, code: string) =>
    api<Session | { verified: true; purpose: 'reset'; resetToken: string }>('POST', '/auth/verify-otp', { otpSessionId, code }),
  /** One-time token from a verified reset code (valid 10 minutes). Signs the person in with the new password. */
  resetPassword: (resetToken: string, password: string) => api<Session>('POST', '/auth/reset-password', { resetToken, password }),
  /** Signs out every other device; this one gets a fresh session. */
  changePassword: (currentPassword: string, newPassword: string) => api<Session>('POST', '/auth/change-password', { currentPassword, newPassword }),
};
