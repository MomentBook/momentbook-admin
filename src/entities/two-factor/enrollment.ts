import "server-only";

import { confirmEnrollment, startEnrollment } from "@/lib/api/two-factor";
import type { TwoFactorEnrollmentDto } from "@/lib/api/types";
import { CODE_SHAPE_MESSAGES, readCode } from "./code";
import { buildQrCode, type QrCode } from "./qr-code";
import { isSetupUnavailable, readCodeRefusal, readSetupRefusal, type Refusal } from "./refusals";

/** What the set-up step shows, and the challenge that finishes it. It lives in
 * the form's state: in the page's memory, never in a URL, cookie or storage. */
export type EnrollmentSetup = { challengeToken: string; secret: string; qr: QrCode };

/** The secret for a new authenticator app. Nothing changes on the account
 * until `finishEnrollment`, so leaving the step half-way locks nobody out. */
export async function beginEnrollment(
  challengeToken: string,
): Promise<{ setup: EnrollmentSetup } | { refusal: Refusal; unavailable: boolean }> {
  try {
    const { secret, otpauthUri } = await startEnrollment(challengeToken);
    return { setup: { challengeToken, secret, qr: buildQrCode(otpauthUri) } };
  } catch (error) {
    return { refusal: readSetupRefusal(error), unavailable: isSetupUnavailable(error) };
  }
}

/** Turns two-factor sign-in on with the app's first code. */
export async function finishEnrollment(
  challengeToken: string,
  text: string,
): Promise<{ enrollment: TwoFactorEnrollmentDto } | { refusal: Refusal }> {
  const code = readCode("app", text);

  if (!code) {
    return { refusal: { place: "field", message: CODE_SHAPE_MESSAGES.app } };
  }

  try {
    return { enrollment: await confirmEnrollment({ challengeToken, code }) };
  } catch (error) {
    // No recovery code can stand in here, so a missing key is said as such.
    return {
      refusal: isSetupUnavailable(error)
        ? readSetupRefusal(error)
        : readCodeRefusal(error, "app"),
    };
  }
}
