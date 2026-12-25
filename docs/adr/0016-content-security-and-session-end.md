# 0016: Content Security Policy, Session Secret and Session End

## Status

Active. Date: 2026-12-25. Amended by
[0017](0017-two-factor-sign-in-and-session-refresh.md) (how `/session/refresh` ends a
session). Amends
[0001](0001-admin-app-ownership-and-runtime.md) (where the policy is set),
[0002](0002-admin-auth-session-boundary.md) (how a session ends by URL),
[0006](0006-editorial-articles-and-guide-support.md) (preview images) and
[0015](0015-library-adoption.md) (what the environment check requires).

## Context

- The policy allowed every inline script and every https image, so it would not
  have stopped an injected script.
- Cloudflare, in front of the admin, writes its analytics script into our HTML.
  It must stay blocked.
- `GET /session/invalidate` and `GET /session/refresh` cleared the session
  cookie for anyone who opened the address, so a link signed the admin out.
- A session secret of one character passed the build.

## Decision

1. **Nonce.** `src/proxy.ts` makes a nonce per request and sends the policy of
   `src/lib/security/content-security-policy.ts`. Next.js puts the nonce on its
   scripts; the root layout passes it to `next-themes`. `next.config.ts` sets
   the other headers and no policy. `/_next/static/` files carry none.
2. **Two policies.** The response has a second one,
   `script-src 'self' 'unsafe-inline'`. A script must pass both, and a nonce
   lets a script in from any host, so this keeps Cloudflare's script out even
   if Cloudflare copies the nonce onto it.
3. **Images** load only from `IMAGE_ORIGINS`
   (`src/lib/security/image-origins.ts`): our CDNs, under their old CloudFront
   addresses too, and
   `upload.wikimedia.org`, the host of every image in the 270 published guides
   on 2026-12-25; plus `NEXT_PUBLIC_PUBLIC_IMAGE_ORIGIN`. The article preview
   shows a link in place of an image from another host. Such an article can
   still be saved, and the public site shows its image.
4. **Secret.** `ADMIN_SESSION_SECRET` has at least 32 characters, or the build
   fails. The error does not print the value.
5. **Ending a session by URL.** A page cannot clear a cookie while it renders,
   so on a 401 or 403 it redirects to `/session/invalidate` with a `proof`, a
   digest of the session's access token (`src/lib/auth/session-end-proof.ts`).
   Without a matching proof a live session is kept and the admin goes to
   `next`. `clearAdminSession` does nothing when the request brought no session
   cookie, which is how a link on another site arrives (`SameSite=Strict`).

## Alternatives Considered

- **`Sec-Fetch-Site` instead of a proof** — rejected: a link opened from a mail
  or chat app says `none`, the same as an address the admin typed.
- **`POST` for `/session/invalidate`** — rejected: a server-rendered page can
  only redirect, and a redirect is a `GET`.
- **`strict-dynamic`** — rejected: our scripts all come from `'self'`, and it
  would let a trusted script load others from any host.
- **A nonce for styles** — not done: `chart.tsx`, the lightbox and React's
  `style` attributes need inline styles.

## Consequences

- A page must render per request to carry the nonce. All of ours did but the
  404 page, which was static and now renders on demand. Next.js's own
  `/_global-error` stays static, so its inline scripts are blocked; its text
  and its reload form need none.
- An inline script that Cloudflare adds with the nonce copied onto it (its
  JavaScript Detections, not its analytics) would pass both policies.
- Every request but static files runs the proxy.
- A new image host is added to `IMAGE_ORIGINS`; a new external script needs a
  change to both policies.
- Changing the secret signs every admin out.
