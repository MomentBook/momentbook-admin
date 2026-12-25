"use client";

import { useActionState, useState, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ConfirmActionForm } from "@/components/confirm-action-form";
import { DateValue, Field, SectionNote } from "@/components/detail-parts";
import { FlashBanner } from "@/components/flash-banner";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CodeField } from "@/entities/two-factor/components/code-field";
import { EnrollStep } from "@/entities/two-factor/components/enroll-step";
import { RecoveryCodesStep } from "@/entities/two-factor/components/recovery-codes-step";
import type { Refusal } from "@/entities/two-factor/refusals";
import {
  changeAccountSecurityAction,
  type AccountSecurityState,
} from "@/features/account-security/actions";
import type { AccountSecurity } from "@/features/account-security/loader";
import { PasswordForm } from "./password-form";

/** Below this many recovery codes the page asks for new ones. */
const FEW_RECOVERY_CODES = 3;

/** What a dialog's form says, once it has been sent from this dialog. */
function DialogRefusal({ refusal }: { refusal: Refusal | null }) {
  const [earlier] = useState(refusal);
  const current = refusal === earlier ? null : refusal;

  return (
    <FlashBanner
      flash={current?.place === "form" ? { tone: "error", message: current.message } : null}
    />
  );
}

function CodeConfirmForm({
  intent,
  refusal,
  ...form
}: { intent: string; refusal: Refusal | null } & Omit<
  ComponentProps<typeof ConfirmActionForm>,
  "fields" | "keepOpen" | "children"
>) {
  return (
    <ConfirmActionForm {...form} fields={{ intent }} keepOpen>
      <CodeField id={`${intent}-code`} refusal={refusal} allowRecovery />
      <DialogRefusal refusal={refusal} />
    </ConfirmActionForm>
  );
}

function describeCodesLeft(left: number): string {
  if (left === 0) return "No recovery codes are left. Make new codes.";
  return `Only ${left} recovery ${left === 1 ? "code is" : "codes are"} left. Make new codes.`;
}

function EnrolledStatus({
  security,
  action,
  refusal,
}: {
  security: Extract<AccountSecurity, { status: "on" }>;
  action: (formData: FormData) => void;
  refusal: Refusal | null;
}) {
  const left = security.recoveryCodesLeft;

  return (
    <>
      <FlashBanner
        flash={
          left < FEW_RECOVERY_CODES ? { tone: "error", message: describeCodesLeft(left) } : null
        }
      />
      <dl className="grid grid-cols-2 gap-3">
        <Field label="Set up">
          <DateValue value={security.enrolledAt} withTime />
        </Field>
        <Field label="Recovery codes left">{left}</Field>
      </dl>
      <div className="flex flex-wrap gap-2">
        <CodeConfirmForm
          intent="replace-app"
          action={action}
          refusal={refusal}
          triggerLabel="Change app"
          title="Change the authenticator app?"
          description="Next you set up the new app. The current one keeps working until the new one is on."
          confirmLabel="Continue"
        />
        <CodeConfirmForm
          intent="renew-codes"
          action={action}
          refusal={refusal}
          triggerLabel="Make new recovery codes"
          title="Make new recovery codes?"
          description="You get 10 new codes. The codes you saved before stop working."
          confirmLabel="Make new codes"
        />
        <CodeConfirmForm
          intent="turn-off"
          action={action}
          refusal={refusal}
          triggerLabel="Turn off"
          triggerVariant="destructive"
          title="Turn off two-factor sign-in?"
          description="Signing in will need only the password. Your recovery codes stop working."
          confirmLabel="Turn off"
        />
      </div>
    </>
  );
}

function TwoFactorSteps({
  security,
  email,
  onLeaveStep,
}: {
  security: AccountSecurity;
  email: string | null;
  onLeaveStep: () => void;
}) {
  const [state, act, pending] = useActionState<AccountSecurityState, FormData>(
    changeAccountSecurityAction,
    { refusal: null },
  );

  if (state.step === "enroll") {
    return (
      <EnrollStep
        action={act}
        pending={pending}
        setup={state.setup}
        refusal={state.refusal}
        onCancel={onLeaveStep}
        cancelLabel="Cancel"
      />
    );
  }

  if (state.step === "recovery-codes") {
    return <RecoveryCodesStep codes={state.codes} onDone={onLeaveStep} />;
  }

  let status: ReactNode;

  switch (security.status) {
    case "unsupported":
      return <SectionNote>This server does not have two-factor sign-in yet.</SectionNote>;
    case "on":
      status = <EnrolledStatus security={security} action={act} refusal={state.refusal} />;
      break;
    case "off":
      status = (
        <>
          <p className="text-sm">
            Signing in will ask for a code from an authenticator app after your password. Enter your
            password to set it up.
          </p>
          <PasswordForm action={act} pending={pending} email={email} refusal={state.refusal} />
        </>
      );
  }

  return (
    <>
      <FlashBanner
        flash={
          state.refusal?.place === "page" ? { tone: "error", message: state.refusal.message } : null
        }
      />
      {status}
    </>
  );
}

/** Two-factor sign-in of the signed-in admin. A step takes the card's place
 * until it is finished or left; then the page loads the status again. */
export function TwoFactorCard({
  security,
  email,
}: {
  security: AccountSecurity;
  email: string | null;
}) {
  const router = useRouter();
  const [round, setRound] = useState(0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Two-factor sign-in</CardTitle>
        {security.status === "unsupported" ? null : (
          <CardAction>
            <StatusBadge tone={security.status === "on" ? "success" : "neutral"}>
              {security.status === "on" ? "On" : "Off"}
            </StatusBadge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <TwoFactorSteps
          key={round}
          security={security}
          email={email}
          onLeaveStep={() => {
            setRound(round + 1);
            router.refresh();
          }}
        />
      </CardContent>
    </Card>
  );
}
