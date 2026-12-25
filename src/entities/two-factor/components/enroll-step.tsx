"use client";

import { FlashBanner } from "@/components/flash-banner";
import { Button } from "@/components/ui/button";
import { groupByFour } from "../code";
import type { EnrollmentSetup } from "../enrollment";
import type { Refusal } from "../refusals";
import { CodeField } from "./code-field";
import { CopyButton } from "./copy-button";

/** Sets an authenticator app up: the QR code or its key, then the app's first
 * code. The QR code sits on white in both themes, so that phones can read it. */
export function EnrollStep({
  action,
  pending,
  setup,
  refusal,
  onCancel,
  cancelLabel,
}: {
  action: (formData: FormData) => void;
  pending: boolean;
  setup: EnrollmentSetup;
  refusal: Refusal | null;
  onCancel: () => void;
  cancelLabel: string;
}) {
  const { qr, secret } = setup;

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm">
        Scan this with an authenticator app, such as Google Authenticator, then enter the code it
        shows.
      </p>
      <svg
        role="img"
        aria-label="QR code for your authenticator app. The setup key below does the same."
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        shapeRendering="crispEdges"
        className="size-52 rounded-md bg-white text-black"
      >
        <path d={qr.path} fill="currentColor" />
      </svg>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm text-muted-foreground">
          On this phone, or cannot scan? Add an account in the app with this setup key.
        </p>
        <code className="font-mono text-sm break-words">{groupByFour(secret)}</code>
        <CopyButton text={secret} label="Copy setup key" />
      </div>
      <CodeField id="enroll-code" refusal={refusal} autoFocus />
      <FlashBanner
        flash={refusal?.place === "form" ? { tone: "error", message: refusal.message } : null}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Checking..." : "Turn on"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </form>
  );
}
