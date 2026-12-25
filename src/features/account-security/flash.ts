import {
  resolveFlash,
  type Flash,
  type FlashMessages,
  type FlashQuery,
} from "@/lib/navigation/flash";

const ACCOUNT_SECURITY_FLASH: FlashMessages<FlashQuery> = {
  mutations: {
    two_factor_disabled: "Two-factor sign-in is off. Signing in needs only the password.",
  },
  errors: {
    two_factor_changed:
      "Two-factor sign-in was changed somewhere else. This page shows how it is now.",
  },
};

export function resolveAccountSecurityBanner(query: FlashQuery): Flash | null {
  return resolveFlash(query, ACCOUNT_SECURITY_FLASH);
}
