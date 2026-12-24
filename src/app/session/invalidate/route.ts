import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ADMIN_ROOT_PATH,
  buildAdminLoginHref,
  sanitizeAdminPath,
  sanitizeAdminSessionRedirectError,
} from "@/lib/navigation/paths";
import { clearAdminSession, getStoredAdminSession } from "@/lib/auth/session";
import { buildSessionEndProof } from "@/lib/auth/session-end-proof";
import { resolveSiteUrl } from "@/lib/navigation/site-url";

function buildRedirectResponse(path: string) {
  return NextResponse.redirect(new URL(path, resolveSiteUrl()));
}

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const requestUrl = new URL(request.url);
  const nextPath =
    sanitizeAdminPath(requestUrl.searchParams.get("next")) ?? ADMIN_ROOT_PATH;
  const error = sanitizeAdminSessionRedirectError(
    requestUrl.searchParams.get("error"),
  );

  const session = await getStoredAdminSession(cookieStore);

  // Not a link our page made for this session: someone else's, or one from
  // before a refresh in another tab. The page itself decides again.
  if (session && requestUrl.searchParams.get("proof") !== buildSessionEndProof(session)) {
    return buildRedirectResponse(nextPath);
  }

  await clearAdminSession(cookieStore);

  return buildRedirectResponse(
    buildAdminLoginHref({
      next: nextPath,
      error: error ?? "session_expired",
    }),
  );
}
