import { NextResponse } from "next/server";

/**
 * The answer for a fetch by Next.js to a route that changes the session, or
 * `null` when the browser itself is loading the address. Such a fetch cannot be
 * answered with a redirect: a click on a link would leave the page blank, and an
 * action's redirect is followed on the server first, where a new cookie would be
 * lost. This answer has no page data, so the browser loads the address itself.
 */
export function answerFetch(request: Request): NextResponse | null {
  const destination = request.headers.get("sec-fetch-dest");

  return destination === null || destination === "document"
    ? null
    : new NextResponse("", { headers: { "Content-Type": "text/plain" } });
}
