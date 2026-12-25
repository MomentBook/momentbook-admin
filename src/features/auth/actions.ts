"use server";

import { redirect } from "next/navigation";
import { readFormText } from "@/lib/actions/admin-action";
import { loginWithEmail } from "@/lib/api/auth";
import { isBackendApiError, readChallengeToken } from "@/lib/api/client";
import { verifyTwoFactor } from "@/lib/api/two-factor";
import { TWO_FACTOR_ERRORS } from "@/lib/api/two-factor-errors";
import type { AuthSessionDto } from "@/lib/api/types";
import { storeSignIn } from "@/lib/auth/sign-in";
import { ADMIN_ROOT_PATH, sanitizeAdminPath } from "@/lib/navigation/paths";
import { CODE_SHAPE_MESSAGES, readCode, type CodeKind } from "@/entities/two-factor/code";
import {
  beginEnrollment,
  finishEnrollment,
  type EnrollmentSetup,
} from "@/entities/two-factor/enrollment";
import { readCodeRefusal, type Refusal } from "@/entities/two-factor/refusals";
import { loginFields } from "./schema";

/** Where a sign-in stands. The API decides every step; this state only carries
 * its challenge from one to the next, and never the password. */
export type LoginState =
  | { step?: undefined; error: string | null }
  | { step: "code"; challengeToken: string; refusal: Refusal | null }
  | { step: "enroll"; setup: EnrollmentSetup; refusal: Refusal | null }
  | { step: "recovery-codes"; codes: string[] };

/** The API requires two-factor sign-in and has no key to set it up with. */
const SETUP_REQUIRED_BUT_UNAVAILABLE =
  "This server requires two-factor sign-in but cannot set it up right now, so you cannot sign in yet.";

/** What the form says when the API refuses or cannot be reached. A 401 does
 * not say whether the account exists. */
function refusal(error: unknown): string {
  if (!isBackendApiError(error)) {
    return "Could not reach the API server.";
  }

  switch (error.statusCode) {
    case 401:
      return "Wrong email or password.";
    case 403:
      return "This account cannot access admin.";
    case 429:
      return "Too many attempts. Wait 15 minutes, then try again.";
    default:
      return "Service unavailable.";
  }
}

/** The step a right password leads to when it is not enough. */
async function readSecondStep(error: unknown): Promise<LoginState | null> {
  const challengeToken = readChallengeToken(error);

  if (!challengeToken || !isBackendApiError(error)) {
    return null;
  }

  switch (error.errorCode) {
    case TWO_FACTOR_ERRORS.required:
      return { step: "code", challengeToken, refusal: null };
    case TWO_FACTOR_ERRORS.enrollmentRequired: {
      const begun = await beginEnrollment(challengeToken);
      return "setup" in begun
        ? { step: "enroll", setup: begun.setup, refusal: null }
        : { error: begun.unavailable ? SETUP_REQUIRED_BUT_UNAVAILABLE : begun.refusal.message };
    }
    default:
      return null;
  }
}

async function finishSignIn(session: AuthSessionDto, formData: FormData): Promise<LoginState> {
  const error = await storeSignIn(session);

  if (error) {
    return { error };
  }

  redirect(sanitizeAdminPath(readFormText(formData, "next") || null) ?? ADMIN_ROOT_PATH);
}

async function signInWithPassword(formData: FormData): Promise<LoginState> {
  const fields = loginFields.safeParse({
    email: readFormText(formData, "email"),
    password: readFormText(formData, "password"),
  });

  if (!fields.success) {
    return { error: fields.error.issues[0]?.message ?? "Enter email and password." };
  }

  let session: AuthSessionDto;

  try {
    session = await loginWithEmail(fields.data);
  } catch (error) {
    return (await readSecondStep(error)) ?? { error: refusal(error) };
  }

  return finishSignIn(session, formData);
}

async function signInWithCode(challengeToken: string, formData: FormData): Promise<LoginState> {
  const kind: CodeKind = readFormText(formData, "codeKind") === "recovery" ? "recovery" : "app";
  const code = readCode(kind, readFormText(formData, "code"));
  const stay = (reason: Refusal): LoginState => ({ step: "code", challengeToken, refusal: reason });

  if (!code) {
    return stay({ place: "field", message: CODE_SHAPE_MESSAGES[kind] });
  }

  let session: AuthSessionDto;

  try {
    session = await verifyTwoFactor({ challengeToken, code });
  } catch (error) {
    const reason = readCodeRefusal(error, kind);
    return reason.place === "page" ? { error: reason.message } : stay(reason);
  }

  return finishSignIn(session, formData);
}

async function enroll(setup: EnrollmentSetup, formData: FormData): Promise<LoginState> {
  const finished = await finishEnrollment(setup.challengeToken, readFormText(formData, "code"));

  if ("refusal" in finished) {
    return finished.refusal.place === "page"
      ? { error: finished.refusal.message }
      : { step: "enroll", setup, refusal: finished.refusal };
  }

  // The codes are shown even if the session could not be stored: the account
  // is enrolled, and Continue then leads back to the sign-in page.
  await storeSignIn(finished.enrollment.session);
  return { step: "recovery-codes", codes: finished.enrollment.recoveryCodes };
}

/** Signs in (`useActionState`), one step a call: the password, then a code or
 * the set-up of an authenticator app when the API asks for it. The last step
 * stores the admin session and goes to `next`. */
export async function loginAdminAction(
  state: LoginState,
  formData: FormData,
): Promise<LoginState> {
  switch (state.step) {
    case "code":
      return signInWithCode(state.challengeToken, formData);
    case "enroll":
      return enroll(state.setup, formData);
    default:
      return signInWithPassword(formData);
  }
}
