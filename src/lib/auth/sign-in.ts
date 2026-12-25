import "server-only";

import { cookies } from "next/headers";
import type { AuthSessionDto } from "@/lib/api/types";
import { createAdminSession } from "./session";
import { buildAdminSession } from "./session-schema";
import { hasAdminRole, readTokenClaims } from "./token";

/** The v3 sign-in body is the bare `AuthSessionDto`; it is read defensively
 * because it comes over the network. */
type SignInPayload =
  | (Partial<Pick<AuthSessionDto, "accessToken" | "refreshToken">> & {
      user?: Partial<Pick<AuthSessionDto["user"], "id" | "name" | "email">>;
    })
  | null
  | undefined;

/** Stores the session a finished sign-in answered with. Returns why it could
 * not be stored, or `null`. */
export async function storeSignIn(payload: SignInPayload): Promise<string | null> {
  const user = payload?.user;
  const accessToken = payload?.accessToken;
  const refreshToken = payload?.refreshToken;

  if (!user?.id || !accessToken || !refreshToken) {
    return "Incomplete login response.";
  }

  const claims = readTokenClaims(accessToken);

  if (!claims) {
    return "Invalid token response.";
  }

  if (!hasAdminRole(claims)) {
    return "This account does not have admin access.";
  }

  try {
    await createAdminSession(
      await cookies(),
      buildAdminSession(
        { accessToken, refreshToken },
        {
          userId: user.id,
          email: typeof user.email === "string" ? user.email : null,
          name: typeof user.name === "string" ? user.name : null,
        },
      ),
    );
  } catch {
    return "Could not create session.";
  }

  return null;
}
