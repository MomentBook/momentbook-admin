# 0017: Two-Factor Sign-In Screens and Session Refresh

## Status

Active. Date: 2026-12-25. Amends
[0002](0002-admin-auth-session-boundary.md) (sign-in has steps; when a refresh
ends the session) and [0016](0016-content-security-and-session-end.md) (a third
way to `/session/refresh`). The API's side is momentbook-api ADR-0126.

## Context

- The API asks an enrolled admin for a second step: an authenticator app's code
  or a recovery code. It answers the password with a 403 and a challenge token.
  The admin dropped the `errorCode` and showed every 403 as "no access".
- Signing in again now takes a code, so losing a session costs more. Two tabs
  that refreshed together could sign the admin out: a refresh token works once,
  the tab whose token was already used got a 401, and its answer cleared the
  cookie the other tab had just stored. A refresh that met a 5xx, a 429 or no
  answer cleared it too.
- Sending a used refresh token again, more than ten seconds later, makes the
  API end every session of the account.

## Decision

1. **The API decides.** No cookie or screen says a step was passed. A session
   is stored only from an `AuthSessionDto`, so a right password alone opens no
   workspace page.
2. **Steps live in the form's state.** `loginAdminAction` and
   `changeAccountSecurityAction` return the next step to `useActionState`. The
   challenge token, the app's secret and the recovery codes are in the page's
   memory and in request bodies, never in a URL, cookie, storage or log; the
   client's error keeps the token in a private field, and `next dev` does not
   print action arguments. The password is not in the state. A reload starts
   again, which locks nobody out: the account changes only when the first code
   is confirmed.
3. **The QR code is drawn on the server** with `uqr` (no dependencies) as an
   SVG path, so the policy of ADR 0016 stays as it is and no other service sees
   the secret.
4. **Only the API ends a session.** `refreshAdminSession` never clears the
   cookie. A 401, or a 403 with an `errorCode`, means *ended*; anything else
   means *unavailable*: the session is kept and `/login` says so with "Try
   again". After no answer or a 5xx the token may be used up, so it is sent once
   more at once, which the API allows; a repeat minutes later would look like
   theft.
5. **An ended refresh looks again.** It redirects to
   `/session/refresh?spent=<digest>`. The browser's next request brings the
   cookie it holds by then: when it is another session, another tab renewed it
   and the admin goes on to `next`. When it is the same one, the route waits a
   second, twice at most, then clears it. It never sends the spent token.
   `/session/invalidate`, where a page's 401 leads, asks the same way: a
   session whose access token alone was refused goes on, unless it was stored
   within the last minute. Both routes work for document loads only. A fetch by Next.js gets an
   empty text answer, which makes the browser load the address itself: a
   redirect left the page blank after a click on a link, and Next.js follows an
   action's redirect on the server first, where a new cookie is lost.
6. **A server action never runs on a guess.** When its refresh is refused or
   unanswered, the action does not run, and its page says nothing was changed.
7. **A 403 that asks for two-factor sign-in ends the session with its own
   notice**, on pages and in actions, also where a 403 is otherwise a banner
   (`src/lib/auth/session-end.ts`).

## Alternatives Considered

- **A lock or a shared result for refreshes** — rejected: Vercel runs requests
  in separate instances, so it would need a store.
- **Keeping the challenge in an encrypted cookie** — rejected: it would survive
  the page, and a cookie would look like proof of the first step.
- **Refreshing in `proxy.ts`** — rejected: two tabs still send two requests,
  and the loser is still refused.
- **An `otpauth://` link for phones** — rejected: it puts the secret in an
  address. Phones copy the setup key.

## Consequences

- A session that really ended takes up to two more seconds to reach the sign-in
  page, except when another sign-in replaced it or the account is banned.
- Leaving the recovery codes before they are saved loses them. New ones are
  made on `/account-security` with a code.
- An API without these routes (404), or without its encryption key (503), leaves
  signing in as it was; only `/account-security` says that it cannot be used.
- Turning two-factor sign-in on in production comes after this is deployed: the
  admin before it cannot ask for the code.

## Verification

`yarn vitest run scripts/__tests__/admin-session-refresh.test.ts scripts/__tests__/admin-two-factor-sign-in.test.ts scripts/__tests__/admin-account-security.test.tsx`
