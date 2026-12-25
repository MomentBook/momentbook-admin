import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_ROOT_PATH,
  buildAdminLoginHref,
  sanitizeAdminPath,
  sanitizeAdminSessionRedirectError,
} from "@/lib/navigation/paths";
import {
  buildSpentSessionHref,
  clearAdminSession,
  getStoredAdminSession,
  renewAdminSession,
} from "@/lib/auth/session";
import { readStoredAt } from "@/lib/auth/session-schema";
import { buildSessionEndProof } from "@/lib/auth/session-end-proof";
import { answerFetch } from "@/lib/navigation/document-request";
import { resolveSiteUrl } from "@/lib/navigation/site-url";

function buildRedirectResponse(path: string) {
  return NextResponse.redirect(new URL(path, resolveSiteUrl()));
}

/** A session stored this recently that the API refuses again is over; renewing
 * it once more would go round in circles. */
const JUST_STORED_MS = 60_000;

export async function GET(request: Request) {
  const fetchAnswer = answerFetch(request);

  if (fetchAnswer) {
    return fetchAnswer;
  }

  const cookieStore = await cookies();
  const requestUrl = new URL(request.url);
  const nextPath =
    sanitizeAdminPath(requestUrl.searchParams.get("next")) ?? ADMIN_ROOT_PATH;
  const error =
    sanitizeAdminSessionRedirectError(requestUrl.searchParams.get("error")) ?? "session_expired";

  const session = await getStoredAdminSession(cookieStore);

  // Not a link our page made for this session: someone else's, or one from
  // before a refresh in another tab. The page itself decides again.
  if (session && requestUrl.searchParams.get("proof") !== buildSessionEndProof(session)) {
    return buildRedirectResponse(nextPath);
  }

  // A page's 401 refuses the access token. Whether the session is over too, and
  // why, only a refresh tells.
  if (session && error === "session_expired") {
    const outcome = await renewAdminSession(cookieStore, session);

    if (outcome.status === "ended") {
      return buildRedirectResponse(buildSpentSessionHref(session, outcome.error, nextPath));
    }

    if (outcome.status === "unavailable") {
      return buildRedirectResponse(
        buildAdminLoginHref({ next: nextPath, error: "service_unavailable" }),
      );
    }

    if (Date.now() - readStoredAt(session) > JUST_STORED_MS) {
      return buildRedirectResponse(nextPath);
    }
  }

  await clearAdminSession(cookieStore);

  return buildRedirectResponse(
    buildAdminLoginHref({
      next: nextPath,
      error,
    }),
  );
}
