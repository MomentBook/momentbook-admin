import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_ROOT_PATH,
  buildAdminLoginHref,
  buildAdminSessionRefreshHref,
  sanitizeAdminPath,
  sanitizeAdminSessionRedirectError,
} from "@/lib/navigation/paths";
import {
  buildSpentSessionHref,
  clearAdminSession,
  getStoredAdminSession,
  refreshAdminSession,
} from "@/lib/auth/session";
import { buildSpentSessionMark } from "@/lib/auth/session-end-proof";
import { answerFetch } from "@/lib/navigation/document-request";
import { resolveSiteUrl } from "@/lib/navigation/site-url";

/** How often, and how far apart, a refused session is looked at again: the
 * other tab's new cookie may still be on its way. */
const LOOKS = 2;
const LOOK_INTERVAL_MS = 1_000;

function buildRedirectResponse(path: string) {
  return NextResponse.redirect(new URL(path, resolveSiteUrl()));
}

export async function GET(request: Request) {
  const fetchAnswer = answerFetch(request);

  if (fetchAnswer) {
    return fetchAnswer;
  }

  const cookieStore = await cookies();
  const query = new URL(request.url).searchParams;
  const next = sanitizeAdminPath(query.get("next")) ?? ADMIN_ROOT_PATH;
  const error = sanitizeAdminSessionRedirectError(query.get("error")) ?? "session_expired";
  const spent = query.get("spent");
  const session = await getStoredAdminSession(cookieStore);

  if (!session) {
    await clearAdminSession(cookieStore);
    return buildRedirectResponse(buildAdminLoginHref({ next, error }));
  }

  if (spent === null) {
    const outcome = await refreshAdminSession(cookieStore, session);

    switch (outcome.status) {
      case "active":
        return buildRedirectResponse(next);
      case "ended":
        return buildRedirectResponse(buildSpentSessionHref(session, outcome.error, next));
      case "unavailable":
        return buildRedirectResponse(buildAdminLoginHref({ next, error: "service_unavailable" }));
    }
  }

  // The API refused the session named by `spent`. Its token is not sent again:
  // after a few seconds the API takes that for theft and ends every session.
  if (buildSpentSessionMark(session) !== spent) {
    return buildRedirectResponse(next);
  }

  const look = Number(query.get("look")) || 0;

  if (error === "session_expired" && look < LOOKS) {
    await new Promise<void>((resolve) => setTimeout(resolve, LOOK_INTERVAL_MS));
    return buildRedirectResponse(
      buildAdminSessionRefreshHref({ next, spent: { mark: spent, error, look: look + 1 } }),
    );
  }

  await clearAdminSession(cookieStore);
  return buildRedirectResponse(buildAdminLoginHref({ next, error }));
}
