import "server-only";

import { isBackendApiError } from "@/lib/api/client";
import { getTwoFactorStatus } from "@/lib/api/two-factor";
import { TWO_FACTOR_ERRORS } from "@/lib/api/two-factor-errors";

export type AccountSecurity =
  | { status: "on"; enrolledAt: string; recoveryCodesLeft: number }
  | { status: "off" }
  /** The API is older than two-factor sign-in. */
  | { status: "unsupported" };

export async function loadAccountSecurity(accessToken: string): Promise<AccountSecurity> {
  try {
    const { enrolledAt, recoveryCodesLeft } = await getTwoFactorStatus(accessToken);
    return { status: "on", enrolledAt, recoveryCodesLeft };
  } catch (error) {
    if (isBackendApiError(error)) {
      if (error.errorCode === TWO_FACTOR_ERRORS.notEnrolled) {
        return { status: "off" };
      }

      if (error.statusCode === 404) {
        return { status: "unsupported" };
      }
    }

    throw error;
  }
}
