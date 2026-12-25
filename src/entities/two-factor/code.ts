/** What proves the second step: the authenticator app's six digits, or one of
 * the ten recovery codes. */
export type CodeKind = "app" | "recovery";

const PATTERNS: Record<CodeKind, RegExp> = {
  app: /^\d{6}$/,
  // Four groups of four base32 characters; the API reads them without dashes.
  recovery: /^[A-Z2-7]{16}$/,
};

/**
 * A typed or pasted code as the API takes it, or `null` when it cannot be one:
 * spaces, dashes and full-width digits are fine. Checked before the request,
 * because the API counts every wrong code.
 */
export function readCode(kind: CodeKind, text: string): string | null {
  const code = text.normalize("NFKC").replace(/[\s\p{Pd}]/gu, "").toUpperCase();
  return PATTERNS[kind].test(code) ? code : null;
}

/** What the form says to a code of the wrong shape. */
export const CODE_SHAPE_MESSAGES: Record<CodeKind, string> = {
  app: "Enter the 6 digits from your authenticator app.",
  recovery: "Enter a recovery code: 4 groups of 4 letters and digits.",
};

/** Groups of four, for reading a setup key from the screen. */
export function groupByFour(text: string): string {
  return text.match(/.{1,4}/g)?.join(" ") ?? text;
}
