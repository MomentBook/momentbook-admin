/** The `errorCode`s of two-factor sign-in (momentbook-api ADR-0126). */
export const TWO_FACTOR_ERRORS = {
  required: "TWO_FACTOR_REQUIRED",
  enrollmentRequired: "TWO_FACTOR_ENROLLMENT_REQUIRED",
  challengeInvalid: "TWO_FACTOR_CHALLENGE_INVALID",
  codeInvalid: "TWO_FACTOR_CODE_INVALID",
  alreadyEnrolled: "TWO_FACTOR_ALREADY_ENROLLED",
  notEnrolled: "TWO_FACTOR_NOT_ENROLLED",
  unavailable: "TWO_FACTOR_UNAVAILABLE",
} as const;
