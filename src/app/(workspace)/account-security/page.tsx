import type { Metadata } from "next";
import { FlashBanner } from "@/components/flash-banner";
import { renderWorkspacePage } from "@/components/layout/workspace-page";
import { loadFlashParams } from "@/lib/navigation/params";
import { ADMIN_ACCOUNT_SECURITY_PATH } from "@/lib/navigation/paths";
import { TwoFactorCard } from "@/features/account-security/components/two-factor-card";
import { resolveAccountSecurityBanner } from "@/features/account-security/flash";
import { loadAccountSecurity } from "@/features/account-security/loader";

export const metadata: Metadata = {
  title: "Account Security",
};

export default async function AccountSecurityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const banner = resolveAccountSecurityBanner(loadFlashParams(await searchParams));

  return renderWorkspacePage({
    active: "account",
    errorHeading: "Account security is temporarily unavailable.",
    returnTo: ADMIN_ACCOUNT_SECURITY_PATH,
    load: loadAccountSecurity,
    render: (security, _counts, session) => (
      <div className="flex max-w-2xl flex-col gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Account security</h1>
          <span className="text-sm break-all text-muted-foreground">
            {session.email ?? session.name}
          </span>
        </div>
        <FlashBanner flash={banner} />
        <TwoFactorCard security={security} email={session.email} />
      </div>
    ),
  });
}
