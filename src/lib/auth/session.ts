import "server-only";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { EncryptJWT, jwtDecrypt } from "jose";
import { type AdminSession, adminSessionSchema, buildAdminSession } from "./session-schema";
import { hasAdminRole, readTokenClaims } from "./token";
import { buildSpentSessionMark } from "./session-end-proof";
import { refreshAdminTokens } from "@/lib/api/auth";
import { isBackendApiError } from "@/lib/api/client";
import {
  buildAdminLoginHref,
  buildAdminSessionRefreshHref,
  withAdminQuery,
  type AdminSessionRedirectError,
} from "@/lib/navigation/paths";
import { ENV } from "@/lib/env";

const ADMIN_SESSION_COOKIE_NAME = "momentbook_admin_session";
const ADMIN_SESSION_COOKIE_PATH = "/";
const ACCESS_TOKEN_REFRESH_WINDOW_MS = 60_000;

function isSessionCookieSecure(): boolean {
  const siteUrl = ENV.ADMIN_SITE_URL;

  if (siteUrl) {
    try {
      return new URL(siteUrl).protocol === "https:";
    } catch {
      // fall through
    }
  }

  return process.env.NODE_ENV === "production";
}

export type AdminCookieStore = Awaited<
  ReturnType<typeof import("next/headers").cookies>
>;

function getSessionSecret(): Uint8Array {
  const raw = ENV.ADMIN_SESSION_SECRET?.trim();

  if (!raw) {
    throw new Error("Missing required server env: ADMIN_SESSION_SECRET");
  }

  return createHash("sha256").update(raw).digest();
}

async function encryptAdminSession(session: AdminSession): Promise<string> {
  return new EncryptJWT(session)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(session.refreshTokenExpiresAt / 1000))
    .encrypt(getSessionSecret());
}

export async function createAdminSession(
  cookieStore: AdminCookieStore,
  session: AdminSession,
): Promise<void> {
  const expires = new Date(session.refreshTokenExpiresAt);
  const encrypted = await encryptAdminSession(session);

  cookieStore.set(ADMIN_SESSION_COOKIE_NAME, encrypted, {
    httpOnly: true,
    secure: isSessionCookieSecure(),
    sameSite: "strict",
    expires,
    path: ADMIN_SESSION_COOKIE_PATH,
  });
}

async function readStoredAdminSessionCookie(
  cookieStore: AdminCookieStore,
): Promise<AdminSession | null> {
  const encrypted = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;

  if (!encrypted) {
    return null;
  }

  try {
    const { payload } = await jwtDecrypt(encrypted, getSessionSecret());
    const parsed = adminSessionSchema.safeParse(payload);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function getStoredAdminSession(
  cookieStore: AdminCookieStore,
): Promise<AdminSession | null> {
  const session = await readStoredAdminSessionCookie(cookieStore);

  if (!session) {
    return null;
  }

  if (session.refreshTokenExpiresAt <= Date.now()) {
    return null;
  }

  return session;
}

function requiresAdminSessionRefresh(session: AdminSession): boolean {
  return (
    session.accessTokenExpiresAt - Date.now() <= ACCESS_TOKEN_REFRESH_WINDOW_MS
  );
}

/** What came of a refresh. Only `ended` is the API's word that the session is
 * over; `unavailable` says nothing about it. */
export type RefreshOutcome =
  | { status: "active"; session: AdminSession }
  | { status: "ended"; error: AdminSessionRedirectError }
  | { status: "unavailable" };

/** Why the API refused a refresh, or `unavailable`. A 403 without an
 * `errorCode` is not from the API (a proxy in between answers so). */
function readRefreshRefusal(error: unknown): RefreshOutcome {
  if (isBackendApiError(error) && error.statusCode === 401) {
    return {
      status: "ended",
      error: error.errorCode === "SESSION_SUPERSEDED" ? "session_superseded" : "session_expired",
    };
  }

  if (isBackendApiError(error) && error.statusCode === 403 && error.errorCode) {
    return { status: "ended", error: "admin_access_denied" };
  }

  return { status: "unavailable" };
}

/** No answer, or a 5xx: the API may have used the token up already. */
function isAnswerLost(error: unknown): boolean {
  return !isBackendApiError(error) || error.statusCode >= 500;
}

/** Asks once more at once when the answer was lost. The API takes a repeat
 * within seconds for one, and answers 401 if the token was used; a repeat made
 * later, by the admin trying again, would look like theft to it. */
async function requestTokens(refreshToken: string) {
  try {
    return await refreshAdminTokens(refreshToken);
  } catch (error) {
    if (!isAnswerLost(error)) {
      throw error;
    }

    return refreshAdminTokens(refreshToken);
  }
}

/**
 * Renews a session and stores it. It never clears the cookie: a refresh token
 * works once, so of two tabs that refresh together one is refused, and its
 * answer would wipe the session the other just stored. `/session/refresh`
 * clears it, once the browser has shown what it still holds.
 */
export async function renewAdminSession(
  cookieStore: AdminCookieStore,
  session: AdminSession,
): Promise<RefreshOutcome> {
  let nextSession: AdminSession;

  try {
    const refreshed = await requestTokens(session.refreshToken);
    const claims = readTokenClaims(refreshed.accessToken);

    if (claims && !hasAdminRole(claims)) {
      return { status: "ended", error: "admin_access_denied" };
    }

    nextSession = buildAdminSession(refreshed, session);
  } catch (error) {
    return readRefreshRefusal(error);
  }

  await createAdminSession(cookieStore, nextSession);
  return { status: "active", session: nextSession };
}

/** Renews a session that is about to end; any other is left as it is. */
export async function refreshAdminSession(
  cookieStore: AdminCookieStore,
  session: AdminSession,
): Promise<RefreshOutcome> {
  return requiresAdminSessionRefresh(session)
    ? renewAdminSession(cookieStore, session)
    : { status: "active", session };
}

/** Where a refused refresh goes on: a new request, which brings the cookie the
 * browser holds by then. */
export function buildSpentSessionHref(
  session: AdminSession,
  error: AdminSessionRedirectError,
  next: string,
): string {
  return buildAdminSessionRefreshHref({
    next,
    spent: { mark: buildSpentSessionMark(session), error },
  });
}

/** Clears the cookie the request brought. A request without one gets no answer
 * that touches it: a link on another site arrives without the cookie
 * (`SameSite=Strict`), and clearing there would sign the admin out. */
export async function clearAdminSession(
  cookieStore: AdminCookieStore,
): Promise<void> {
  if (!cookieStore.get(ADMIN_SESSION_COOKIE_NAME)) {
    return;
  }

  cookieStore.set(ADMIN_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isSessionCookieSecure(),
    sameSite: "strict",
    expires: new Date(0),
    path: ADMIN_SESSION_COOKIE_PATH,
  });
}

export async function requireAdminApiSession(
  cookieStore: AdminCookieStore,
  nextPath: string,
): Promise<AdminSession> {
  const session = await getStoredAdminSession(cookieStore);

  if (!session) {
    redirect(
      buildAdminLoginHref({
        next: nextPath,
        error: "session_expired",
      }),
    );
  }

  if (requiresAdminSessionRefresh(session)) {
    redirect(
      buildAdminSessionRefreshHref({
        next: nextPath,
      }),
    );
  }

  return session;
}

export async function requireAdminActionSession(
  cookieStore: AdminCookieStore,
  nextPath: string,
): Promise<AdminSession> {
  const session = await getStoredAdminSession(cookieStore);

  if (!session) {
    redirect(
      buildAdminLoginHref({
        next: nextPath,
        error: "session_expired",
      }),
    );
  }

  const outcome = await refreshAdminSession(cookieStore, session);

  if (outcome.status === "active") {
    return outcome.session;
  }

  // The action does not run, and the page it returns to says so.
  const next = withAdminQuery(nextPath, {
    mutation: null,
    message: null,
    error: "change_not_sent",
  });

  redirect(
    outcome.status === "ended"
      ? buildSpentSessionHref(session, outcome.error, next)
      : buildAdminLoginHref({ next, error: "service_unavailable" }),
  );
}
