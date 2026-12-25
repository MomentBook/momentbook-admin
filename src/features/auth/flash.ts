import { resolveFlash, type Flash, type FlashMessages } from "@/lib/navigation/flash";

type LoginNoticeQuery = { loggedOut: string | null; error: string | null };

const LOGIN_FLASH: FlashMessages<{ mutation: string | null; error: string | null }> = {
  mutations: {
    signed_out: "Signed out.",
  },
  errors: {
    missing_fields: "Enter email and password.",
    invalid_credentials: "Wrong email or password.",
    admin_only: "This account is not authorized for admin access.",
    admin_access_denied: "This account no longer has admin access.",
    session_expired: "Session expired. Sign in again.",
    session_superseded: "This account signed in somewhere else, which ended this session. Sign in again.",
    two_factor_required: "Two-factor sign-in is on for this account. Sign in again with a code.",
    two_factor_enrollment_required:
      "Admin accounts now need two-factor sign-in. Sign in again to set it up.",
    service_unavailable: "The API server is not answering.",
  },
};

/** The notice the sign-in page opens with: "Signed out." after
 * `?loggedOut=1`, else why the last session ended (`?error=`). */
export function resolveLoginNotice(query: LoginNoticeQuery): Flash | null {
  return resolveFlash(
    { mutation: query.loggedOut === "1" ? "signed_out" : null, error: query.error },
    LOGIN_FLASH,
  );
}
