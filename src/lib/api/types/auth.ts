// ──────────────────────────────────────────────
// Auth API types: aliases of the generated v3 DTOs (ADR 0012).
// ──────────────────────────────────────────────

import type {
  AuthSessionDto as GeneratedAuthSessionDto,
  EmailLoginDto as GeneratedEmailLoginDto,
  TokenPairDto as GeneratedTokenPairDto,
  TwoFactorChallengeDto as GeneratedTwoFactorChallengeDto,
  TwoFactorEnrollmentDto as GeneratedTwoFactorEnrollmentDto,
  TwoFactorEnrollmentStartDto as GeneratedTwoFactorEnrollmentStartDto,
  TwoFactorStatusDto as GeneratedTwoFactorStatusDto,
} from "@/lib/api/generated/auth";

/** The body of `POST /auth/email/login`. */
export type EmailLoginDto = GeneratedEmailLoginDto;
/** The bare body of `POST /auth/email/login` (contract-v3 §2.4). */
export type AuthSessionDto = GeneratedAuthSessionDto;
/** The bare body of `POST /auth/refresh`. */
export type TokenPairDto = GeneratedTokenPairDto;
/** What a right password is answered with before the second step. */
export type TwoFactorChallengeDto = GeneratedTwoFactorChallengeDto;
/** The secret an authenticator app is set up with. */
export type TwoFactorEnrollmentStartDto = GeneratedTwoFactorEnrollmentStartDto;
/** Ten recovery codes and the session that replaces the one before. */
export type TwoFactorEnrollmentDto = GeneratedTwoFactorEnrollmentDto;
/** The body of `GET /auth/two-factor`. */
export type TwoFactorStatusDto = GeneratedTwoFactorStatusDto;
