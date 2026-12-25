"use client";

import { useActionState, useState, type ReactNode } from "react";
import { FlashBanner } from "@/components/flash-banner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Flash } from "@/lib/navigation/flash";
import { CodeField } from "@/entities/two-factor/components/code-field";
import { EnrollStep } from "@/entities/two-factor/components/enroll-step";
import { RecoveryCodesStep } from "@/entities/two-factor/components/recovery-codes-step";
import { loginAdminAction, type LoginState } from "@/features/auth/actions";
import { LoginForm } from "./login-form";

const HEADINGS: Record<NonNullable<LoginState["step"]> | "password", [string, string]> = {
  password: ["Sign in to MomentBook", "Use the admin account to continue."],
  code: ["Enter your code", "Your password was right. This account also needs a code."],
  enroll: ["Set up two-factor sign-in", "Admin accounts need an authenticator app to continue."],
  "recovery-codes": ["Save your recovery codes", "Two-factor sign-in is on."],
};

type LoginCardProps = {
  nextPath: string;
  /** Why the last session ended; it belongs to the password step only. */
  notice: Flash | null;
};

function LoginSteps({
  nextPath,
  notice,
  onStartOver,
}: LoginCardProps & { onStartOver: () => void }) {
  const [state, act, pending] = useActionState<LoginState, FormData>(loginAdminAction, {
    error: null,
  });
  const [title, description] = HEADINGS[state.step ?? "password"];
  let body: ReactNode;

  switch (state.step) {
    case "code":
      body = (
        <form action={act} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={nextPath} />
          <CodeField id="sign-in-code" refusal={state.refusal} allowRecovery autoFocus />
          <FlashBanner
            flash={
              state.refusal?.place === "form"
                ? { tone: "error", message: state.refusal.message }
                : null
            }
          />
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Checking..." : "Sign in"}
          </Button>
          <Button type="button" variant="ghost" className="w-full" onClick={onStartOver}>
            Start over
          </Button>
        </form>
      );
      break;
    case "enroll":
      body = (
        <EnrollStep
          action={act}
          pending={pending}
          setup={state.setup}
          refusal={state.refusal}
          onCancel={onStartOver}
          cancelLabel="Start over"
        />
      );
      break;
    case "recovery-codes":
      // A full load: this page was answered before the session existed.
      body = (
        <RecoveryCodesStep codes={state.codes} onDone={() => window.location.replace(nextPath)} />
      );
      break;
    default:
      body = (
        <>
          <FlashBanner flash={notice} />
          <LoginForm action={act} pending={pending} state={state} nextPath={nextPath} />
        </>
      );
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="gap-1">
        <CardTitle className="text-2xl">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{body}</CardContent>
    </Card>
  );
}

/** The sign-in card, one step at a time. Starting over drops everything the
 * steps held. */
export function LoginCard(props: LoginCardProps) {
  const [attempt, setAttempt] = useState(0);

  return <LoginSteps key={attempt} {...props} onStartOver={() => setAttempt(attempt + 1)} />;
}
