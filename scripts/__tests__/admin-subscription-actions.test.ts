import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendApiError } from "@/lib/api/client";
import {
  clearAdminSession,
  cookies,
  form,
  landing,
  redirect,
  requireAdminActionSession,
  signedIn,
} from "./helpers/admin-request";

const resyncAdminUserSubscriptions = vi.fn();

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies }));
vi.mock("@/lib/auth/session", () => ({ clearAdminSession, requireAdminActionSession }));
vi.mock("@/lib/api/subscriptions", () => ({
  resyncAdminUserSubscriptions,
}));

const USER_PAGE = {
  returnTo: "/users/0192f3a4-5b6c-7d8e-9f01-000000000001",
  userId: "0192f3a4-5b6c-7d8e-9f01-000000000001",
};

async function run(fields: Record<string, string> = {}): Promise<string> {
  const { resyncAdminUserSubscriptionsAction } = await import("@/features/users/actions");
  return landing(resyncAdminUserSubscriptionsAction(form({ ...USER_PAGE, ...fields })));
}

describe("resyncAdminUserSubscriptionsAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("asks the server to read the account's subscriptions back from their stores", async () => {
    signedIn();
    resyncAdminUserSubscriptions.mockResolvedValue({ subscriptions: [], notifications: [] });

    const result = await run();

    expect(resyncAdminUserSubscriptions).toHaveBeenCalledWith({
      accessToken: "token",
      userId: "0192f3a4-5b6c-7d8e-9f01-000000000001",
    });
    expect(result).toBe("REDIRECT:/users/0192f3a4-5b6c-7d8e-9f01-000000000001?mutation=subscriptions_checked");
  });

  it("sends nothing for an id that is not a user id", async () => {
    signedIn();

    for (const userId of ["..", "u-1", "0192f3a4-5b6c-7d8e-9f01-000000000001/../x"]) {
      const result = await run({ userId });

      expect(result).toContain("error=missing_user_id");
    }
    expect(resyncAdminUserSubscriptions).not.toHaveBeenCalled();
  });

  it("sends nothing without a user id", async () => {
    signedIn();

    const result = await run({ userId: " " });

    expect(resyncAdminUserSubscriptions).not.toHaveBeenCalled();
    expect(result).toBe("REDIRECT:/users/0192f3a4-5b6c-7d8e-9f01-000000000001?error=missing_user_id");
  });

  it("an expired admin session signs out and returns to the page after login", async () => {
    signedIn();
    resyncAdminUserSubscriptions.mockRejectedValue(new BackendApiError("Unauthorized", 401));

    const result = await run();

    expect(clearAdminSession).toHaveBeenCalledTimes(1);
    expect(result).toContain("REDIRECT:/login");
    expect(result).toContain("session_expired");
  });

  it("an unknown account goes back to the list", async () => {
    signedIn();
    resyncAdminUserSubscriptions.mockRejectedValue(new BackendApiError("User not found", 404));

    const result = await run();

    expect(result).toBe("REDIRECT:/users?error=user_not_found");
  });

  it("a store that could not be asked is a banner with the server's reason, not a logout", async () => {
    signedIn();
    resyncAdminUserSubscriptions.mockRejectedValue(
      new BackendApiError("The store could not be reached.", 503),
    );

    const result = await run();

    expect(clearAdminSession).not.toHaveBeenCalled();
    expect(result).toBe(
      "REDIRECT:/users/0192f3a4-5b6c-7d8e-9f01-000000000001?error=subscriptions_check_failed&message=The+store+could+not+be+reached.",
    );
  });

  it("any other failure is the same banner without a reason", async () => {
    signedIn();
    resyncAdminUserSubscriptions.mockRejectedValue(new Error("boom"));

    const result = await run();

    expect(result).toBe("REDIRECT:/users/0192f3a4-5b6c-7d8e-9f01-000000000001?error=subscriptions_check_failed");
  });
});
