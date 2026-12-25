import { isBackendApiError } from "@/lib/api/client";
import { TWO_FACTOR_ERRORS } from "@/lib/api/two-factor-errors";
import type { CodeKind } from "./code";

/**
 * Why a step did not go through, and where that is said: at the `field`, over
 * the button of the same `form`, or on the `page` when the step is over and
 * the admin starts again.
 */
export type Refusal = { place: "field" | "form" | "page"; message: string };

const TOO_MANY_CODES =
  "Too many wrong codes. Wait 15 minutes, then try again. After 30 in a day the wait can last until the next day.";

/** Setting an app up needs the server's encryption key; codes made before
 * still work (ADR 0017). */
const SETUP_UNAVAILABLE =
  "Two-factor sign-in cannot be set up on this server yet. Signing in works as before.";

function readCommonRefusal(error: unknown): Refusal | null {
  if (!isBackendApiError(error)) {
    return { place: "form", message: "Could not reach the API server. Try again." };
  }

  if (error.errorCode === TWO_FACTOR_ERRORS.challengeInvalid) {
    return {
      place: "page",
      message: "This step ran out of its 10 minutes or was already finished. Start again.",
    };
  }

  if (error.errorCode === TWO_FACTOR_ERRORS.notEnrolled) {
    return {
      place: "page",
      message: "Two-factor sign-in was turned off for this account. Start again.",
    };
  }

  if (error.errorCode === TWO_FACTOR_ERRORS.alreadyEnrolled) {
    return {
      place: "page",
      message: "Two-factor sign-in is already on for this account. Start again.",
    };
  }

  if (error.statusCode === 404) {
    return { place: "form", message: "This server does not have two-factor sign-in yet." };
  }

  return null;
}

/** The refusal of a code, in words for the kind of code that was sent. */
export function readCodeRefusal(error: unknown, kind: CodeKind): Refusal {
  const common = readCommonRefusal(error);

  if (common) {
    return common;
  }

  const { statusCode, errorCode } = error as { statusCode: number; errorCode?: string };

  if (errorCode === TWO_FACTOR_ERRORS.codeInvalid) {
    return {
      place: "field",
      message:
        kind === "app"
          ? "That code is wrong or was already used. Wait for the next code in your app."
          : "That recovery code is wrong or was already used. Try another one.",
    };
  }

  if (statusCode === 429) {
    return { place: "form", message: TOO_MANY_CODES };
  }

  if (errorCode === TWO_FACTOR_ERRORS.unavailable) {
    return {
      place: "form",
      message: "The server cannot check app codes right now. Use a recovery code.",
    };
  }

  if (statusCode === 403) {
    return { place: "page", message: "This account cannot access admin." };
  }

  return { place: "form", message: "The server could not check the code. Try again." };
}

/** The server has no key to keep an app's secret with. */
export function isSetupUnavailable(error: unknown): boolean {
  return isBackendApiError(error) && error.errorCode === TWO_FACTOR_ERRORS.unavailable;
}

/** The refusal of a request for the secret an app is set up with. */
export function readSetupRefusal(error: unknown): Refusal {
  const common = readCommonRefusal(error);

  if (common) {
    return common;
  }

  return {
    place: "form",
    message: isSetupUnavailable(error)
      ? SETUP_UNAVAILABLE
      : "Two-factor sign-in could not be set up. Try again.",
  };
}
