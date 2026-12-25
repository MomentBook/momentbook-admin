import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getStoredAdminSession } from "@/lib/auth/session";
import { loadLoginParams } from "@/lib/navigation/login-routes";
import { ADMIN_ROOT_PATH, sanitizeAdminPath } from "@/lib/navigation/paths";
import { LoginCard } from "@/features/auth/components/login-card";
import { resolveLoginNotice } from "@/features/auth/flash";

export const metadata: Metadata = {
  title: "Admin Sign In",
};

/** The API did not answer a refresh, which says nothing about the session:
 * it is kept, and the page asked for can be tried again (ADR 0017). */
function StillSignedIn({ nextPath }: { nextPath: string }) {
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="gap-1">
        <CardTitle className="text-2xl">The API server is not answering</CardTitle>
        <CardDescription>You were not signed out. Try again in a moment.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild className="w-full">
          {/* A plain link: the page is loaded again, session and all. */}
          <a href={nextPath}>Try again</a>
        </Button>
      </CardContent>
    </Card>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = loadLoginParams(await searchParams);
  const nextPath = sanitizeAdminPath(query.next) ?? ADMIN_ROOT_PATH;
  const session = await getStoredAdminSession(await cookies());
  const unanswered = query.error === "service_unavailable";
  // The answer to a sign-in step renders this page again. The one that set an
  // app up has just stored the session, and still has recovery codes to show.
  const answersStep = (await headers()).has("next-action");

  if (session && !unanswered && !answersStep) {
    redirect(nextPath);
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      {session && unanswered && !answersStep ? (
        <StillSignedIn nextPath={nextPath} />
      ) : (
        <LoginCard nextPath={nextPath} notice={resolveLoginNotice(query)} />
      )}
    </div>
  );
}
