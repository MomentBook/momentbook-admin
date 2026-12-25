import { TWO_FACTOR_ERRORS } from "@/lib/api/two-factor-errors";
import type { AdminSessionRedirectError } from "@/lib/navigation/paths";

/** Why a refusal ends the session, as the sign-in page says it; `null` when it
 * does not. An account that turned two-factor on elsewhere lost no access: it
 * signs in again with a code (ADR 0017). */
export function readSessionEnd(error: {
  statusCode: number;
  errorCode?: string;
}): AdminSessionRedirectError | null {
  if (error.statusCode === 401) {
    return "session_expired";
  }

  if (error.statusCode !== 403) {
    return null;
  }

  switch (error.errorCode) {
    case TWO_FACTOR_ERRORS.required:
      return "two_factor_required";
    case TWO_FACTOR_ERRORS.enrollmentRequired:
      return "two_factor_enrollment_required";
    default:
      return "admin_access_denied";
  }
}
