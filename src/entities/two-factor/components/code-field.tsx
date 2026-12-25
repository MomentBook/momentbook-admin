"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { CodeKind } from "../code";
import type { Refusal } from "../refusals";

/**
 * The code a step asks for, sent as `code` with its `codeKind`. A refusal
 * brings the focus back here. `autoFocus` is for a step that has just replaced
 * another one.
 */
export function CodeField({
  id,
  refusal = null,
  allowRecovery = false,
  autoFocus = false,
}: {
  id: string;
  refusal?: Refusal | null;
  /** Offers a recovery code in place of the app's. */
  allowRecovery?: boolean;
  autoFocus?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<CodeKind>("app");
  // A dialog opened again starts clean: its last refusal is not about this code.
  const [earlier] = useState(refusal);
  const current = refusal === earlier ? null : refusal;
  const problem = current?.place === "field" ? current.message : null;

  useEffect(() => {
    if (autoFocus) {
      input.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    if (current) {
      input.current?.focus();
    }
  }, [current]);

  return (
    <Field className="gap-1.5" data-invalid={Boolean(problem)}>
      <FieldLabel htmlFor={id}>
        {kind === "app" ? "Code from your authenticator app" : "Recovery code"}
      </FieldLabel>
      <input type="hidden" name="codeKind" value={kind} />
      {/* No maxLength: it would cut a code pasted with spaces. */}
      <Input
        key={kind}
        ref={input}
        id={id}
        name="code"
        required
        {...(kind === "app"
          ? { inputMode: "numeric" as const, autoComplete: "one-time-code" }
          : { autoComplete: "off", autoCapitalize: "characters", spellCheck: false })}
        className="font-mono"
        aria-invalid={Boolean(problem)}
        aria-describedby={problem ? `${id}-hint ${id}-error` : `${id}-hint`}
      />
      <FieldDescription id={`${id}-hint`} className="text-xs">
        {kind === "app"
          ? "6 digits. A new code comes every 30 seconds."
          : "One of the 10 codes you saved. Each works once."}
      </FieldDescription>
      <FieldError id={`${id}-error`}>{problem}</FieldError>
      {allowRecovery ? (
        <Button
          type="button"
          variant="link"
          className="h-auto w-fit! self-start p-0"
          onClick={() => {
            // The other field is there before it takes the focus, in the same tap,
            // so that a phone opens its keyboard.
            flushSync(() => setKind(kind === "app" ? "recovery" : "app"));
            input.current?.focus();
          }}
        >
          {kind === "app" ? "Use a recovery code instead" : "Use your authenticator app instead"}
        </Button>
      ) : null}
    </Field>
  );
}
