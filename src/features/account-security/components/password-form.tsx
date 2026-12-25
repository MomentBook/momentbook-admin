"use client";

import { useEffect, useRef, useState } from "react";
import { FlashBanner } from "@/components/flash-banner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { Refusal } from "@/entities/two-factor/refusals";

/** Asks for the password again before a first enrolment. */
export function PasswordForm({
  action,
  pending,
  email,
  refusal,
}: {
  action: (formData: FormData) => void;
  pending: boolean;
  email: string | null;
  refusal: Refusal | null;
}) {
  // Kept through a refusal, which empties the form.
  const [signInEmail, setSignInEmail] = useState(email ?? "");
  const input = useRef<HTMLInputElement>(null);
  const problem = refusal?.place === "field" ? refusal.message : null;

  useEffect(() => {
    if (refusal) {
      input.current?.focus();
    }
  }, [refusal]);

  return (
    <form action={action} className="flex max-w-sm flex-col gap-4">
      <input type="hidden" name="intent" value="enroll" />
      <Field className="gap-1.5">
        <FieldLabel htmlFor="account-email">Email</FieldLabel>
        <Input
          id="account-email"
          name="email"
          type="email"
          autoComplete="username"
          required
          value={signInEmail}
          onChange={(event) => setSignInEmail(event.target.value)}
          aria-describedby="account-email-hint"
        />
        <FieldDescription id="account-email-hint" className="text-xs">
          The email you sign in with.
        </FieldDescription>
      </Field>
      <Field className="gap-1.5" data-invalid={Boolean(problem)}>
        <FieldLabel htmlFor="account-password">Password</FieldLabel>
        <Input
          ref={input}
          id="account-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? "account-password-error" : undefined}
        />
        <FieldError id="account-password-error">{problem}</FieldError>
      </Field>
      <FlashBanner
        flash={refusal?.place === "form" ? { tone: "error", message: refusal.message } : null}
      />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Checking..." : "Set up"}
      </Button>
    </form>
  );
}
