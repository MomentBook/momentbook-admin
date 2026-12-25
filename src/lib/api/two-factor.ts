import "server-only";

import type {
  AuthSessionDto,
  EmailLoginDto,
  TwoFactorChallengeDto,
  TwoFactorEnrollmentDto,
  TwoFactorEnrollmentStartDto,
  TwoFactorStatusDto,
} from "@/lib/api/types";
import { authClient, bearer, dataOf } from "./client";

// Two-factor sign-in for admins (momentbook-api ADR-0126). A challenge token
// goes in a body and nowhere else: never in a URL, a log or a cookie.

// ─── With a challenge ────────────────────────

/** The second step of a sign-in: an app code or a recovery code. */
export async function verifyTwoFactor(body: {
  challengeToken: string;
  code: string;
}): Promise<AuthSessionDto> {
  return dataOf(authClient.POST("/auth/two-factor/verify", { body }));
}

/** Asks for the password again before a first enrolment. */
export async function requestEnrollmentChallenge(
  credentials: EmailLoginDto,
): Promise<TwoFactorChallengeDto> {
  return dataOf(authClient.POST("/auth/two-factor/enrollment/challenge", { body: credentials }));
}

/** The secret to set the app up with; the same one for the same challenge. */
export async function startEnrollment(
  challengeToken: string,
): Promise<TwoFactorEnrollmentStartDto> {
  return dataOf(
    authClient.POST("/auth/two-factor/enrollment/start", { body: { challengeToken } }),
  );
}

export async function confirmEnrollment(body: {
  challengeToken: string;
  code: string;
}): Promise<TwoFactorEnrollmentDto> {
  return dataOf(authClient.POST("/auth/two-factor/enrollment/confirm", { body }));
}

// ─── With a session and a fresh code ─────────

type CodeCall = { accessToken: string; code: string };

/** 409 when the account is not enrolled. */
export async function getTwoFactorStatus(accessToken: string): Promise<TwoFactorStatusDto> {
  return dataOf(authClient.GET("/auth/two-factor", { headers: bearer(accessToken) }));
}

/** Ten new codes; the old ones stop working. */
export async function replaceRecoveryCodes({ accessToken, code }: CodeCall): Promise<string[]> {
  const { recoveryCodes } = await dataOf(
    authClient.POST("/auth/two-factor/recovery-codes", {
      headers: bearer(accessToken),
      body: { code },
    }),
  );
  return recoveryCodes;
}

/** A challenge to enrol another app with; the current one works until then. */
export async function startReplacement({
  accessToken,
  code,
}: CodeCall): Promise<TwoFactorChallengeDto> {
  return dataOf(
    authClient.POST("/auth/two-factor/replacement", {
      headers: bearer(accessToken),
      body: { code },
    }),
  );
}

export async function disableTwoFactor({ accessToken, code }: CodeCall): Promise<void> {
  await authClient.POST("/auth/two-factor/disable", {
    headers: bearer(accessToken),
    body: { code },
  });
}
