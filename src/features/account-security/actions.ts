"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readFormText } from "@/lib/actions/admin-action";
import { isBackendApiError } from "@/lib/api/client";
import {
  disableTwoFactor,
  replaceRecoveryCodes,
  requestEnrollmentChallenge,
  startReplacement,
} from "@/lib/api/two-factor";
import { TWO_FACTOR_ERRORS } from "@/lib/api/two-factor-errors";
import { clearAdminSession, requireAdminActionSession } from "@/lib/auth/session";
import { readSessionEnd } from "@/lib/auth/session-end";
import type { AdminSession } from "@/lib/auth/session-schema";
import { storeSignIn } from "@/lib/auth/sign-in";
import {
  ADMIN_ACCOUNT_SECURITY_PATH,
  buildAdminLoginHref,
  withAdminQuery,
} from "@/lib/navigation/paths";
import { CODE_SHAPE_MESSAGES, readCode, type CodeKind } from "@/entities/two-factor/code";
import {
  beginEnrollment,
  finishEnrollment,
  type EnrollmentSetup,
} from "@/entities/two-factor/enrollment";
import { readCodeRefusal, type Refusal } from "@/entities/two-factor/refusals";

/** What the card shows in place of the account's status, if anything. The
 * secret and the codes live in this state only. */
export type AccountSecurityState =
  | { step?: undefined; refusal: Refusal | null }
  | { step: "enroll"; setup: EnrollmentSetup; refusal: Refusal | null }
  | { step: "recovery-codes"; codes: string[] };

const CHANGED_ELSEWHERE_HREF = withAdminQuery(ADMIN_ACCOUNT_SECURITY_PATH, {
  error: "two_factor_changed",
});

/** Another window turned two-factor sign-in on or off meanwhile. */
function wasChangedElsewhere(error: unknown): boolean {
  return (
    isBackendApiError(error) &&
    (error.errorCode === TWO_FACTOR_ERRORS.notEnrolled ||
      error.errorCode === TWO_FACTOR_ERRORS.alreadyEnrolled)
  );
}

async function openSetup(challengeToken: string): Promise<AccountSecurityState> {
  const begun = await beginEnrollment(challengeToken);
  return "setup" in begun
    ? { step: "enroll", setup: begun.setup, refusal: null }
    : { refusal: begun.refusal };
}

/** The first enrolment starts with the password: the session alone does not
 * show who is at the keyboard. The email comes from the form, because the one
 * in the session is the account's contact email, not always the sign-in one. */
async function startWithPassword(formData: FormData): Promise<AccountSecurityState> {
  // Trimmed, as the sign-in form does.
  const email = readFormText(formData, "email");
  const password = readFormText(formData, "password");
  const refuse = (place: Refusal["place"], message: string): AccountSecurityState => ({
    refusal: { place, message },
  });

  if (!email || !password) {
    return refuse("form", "Enter email and password.");
  }

  let challengeToken: string;

  try {
    ({ challengeToken } = await requestEnrollmentChallenge({ email, password }));
  } catch (error) {
    if (wasChangedElsewhere(error)) {
      redirect(CHANGED_ELSEWHERE_HREF);
    }

    if (!isBackendApiError(error)) {
      return refuse("form", "Could not reach the API server. Try again.");
    }

    switch (error.statusCode) {
      case 401:
        return refuse("field", "Wrong email or password.");
      case 403:
        return refuse("form", "This account cannot access admin.");
      case 404:
        return refuse("form", "This server does not have two-factor sign-in yet.");
      case 429:
        return refuse("form", "Too many attempts. Wait 15 minutes, then try again.");
      default:
        return refuse(
          "form",
          error.errorCode === TWO_FACTOR_ERRORS.unavailable
            ? "Two-factor sign-in cannot be set up on this server yet. Signing in works as before."
            : "The server could not check the password. Try again.",
        );
    }
  }

  return openSetup(challengeToken);
}

/** A change to an enrolled account, each with a code of its own. */
async function changeWithCode(
  intent: string,
  session: AdminSession,
  formData: FormData,
): Promise<AccountSecurityState> {
  const kind: CodeKind = readFormText(formData, "codeKind") === "recovery" ? "recovery" : "app";
  const code = readCode(kind, readFormText(formData, "code"));

  if (!code) {
    return { refusal: { place: "field", message: CODE_SHAPE_MESSAGES[kind] } };
  }

  const call = { accessToken: session.accessToken, code };

  try {
    switch (intent) {
      case "replace-app":
        return await openSetup((await startReplacement(call)).challengeToken);
      case "renew-codes":
        return { step: "recovery-codes", codes: await replaceRecoveryCodes(call) };
      case "turn-off":
        await disableTwoFactor(call);
        break;
      default:
        return { refusal: { place: "form", message: "Choose what to change." } };
    }
  } catch (error) {
    if (wasChangedElsewhere(error)) {
      redirect(CHANGED_ELSEWHERE_HREF);
    }

    const ended = isBackendApiError(error) ? readSessionEnd(error) : null;

    if (ended) {
      await clearAdminSession(await cookies());
      redirect(buildAdminLoginHref({ next: ADMIN_ACCOUNT_SECURITY_PATH, error: ended }));
    }

    return { refusal: readCodeRefusal(error, kind) };
  }

  redirect(withAdminQuery(ADMIN_ACCOUNT_SECURITY_PATH, { mutation: "two_factor_disabled" }));
}

async function finishSetup(
  setup: EnrollmentSetup,
  formData: FormData,
): Promise<AccountSecurityState> {
  const finished = await finishEnrollment(setup.challengeToken, readFormText(formData, "code"));

  if ("refusal" in finished) {
    return finished.refusal.place === "page"
      ? { refusal: finished.refusal }
      : { step: "enroll", setup, refusal: finished.refusal };
  }

  // This session takes the place of the one the page was opened with. The
  // codes are shown even if it could not be stored: the account is enrolled.
  await storeSignIn(finished.enrollment.session);
  return { step: "recovery-codes", codes: finished.enrollment.recoveryCodes };
}

/** Every change on the account security page (`useActionState`), one step a
 * call. Results stay in the state, because they hold what no URL may carry. */
export async function changeAccountSecurityAction(
  state: AccountSecurityState,
  formData: FormData,
): Promise<AccountSecurityState> {
  // The challenge alone decides here, as in the sign-in steps.
  if (state.step === "enroll") {
    return finishSetup(state.setup, formData);
  }

  const session = await requireAdminActionSession(await cookies(), ADMIN_ACCOUNT_SECURITY_PATH);
  const intent = readFormText(formData, "intent");

  return intent === "enroll"
    ? startWithPassword(formData)
    : changeWithCode(intent, session, formData);
}
