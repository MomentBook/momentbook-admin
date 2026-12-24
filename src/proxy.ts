import { NextResponse, type NextRequest } from "next/server";
import {
  buildContentSecurityPolicy,
  SAME_ORIGIN_SCRIPTS_POLICY,
} from "@/lib/security/content-security-policy";

const CSP_HEADER = "Content-Security-Policy";

/** Gives every request its own script nonce (ADR 0016). The page reads it from
 * the request headers, and the browser from the response's policy. */
export function proxy(request: NextRequest): NextResponse {
  const nonce = crypto.randomUUID();
  const policy = buildContentSecurityPolicy(nonce);

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set(CSP_HEADER, policy);

  const response = NextResponse.next({ request: { headers } });
  // Two policies in one header are separated by a comma.
  response.headers.set(CSP_HEADER, `${policy}, ${SAME_ORIGIN_SCRIPTS_POLICY}`);

  return response;
}

export const config = {
  // Everything but the build's own static files, which are no documents.
  matcher: "/((?!_next/static/).*)",
};
