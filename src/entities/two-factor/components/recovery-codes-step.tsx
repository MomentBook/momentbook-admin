"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { CopyButton } from "./copy-button";

const FILE_NAME = "momentbook-admin-recovery-codes.txt";

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = FILE_NAME;
  link.click();
  // After the click has been handled; the browser has its own copy by then.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** The ten recovery codes, shown once. The way on opens when the admin says
 * they are saved. */
export function RecoveryCodesStep({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const intro = useRef<HTMLParagraphElement>(null);
  const [saved, setSaved] = useState(false);
  const text = `${codes.join("\n")}\n`;

  // The step replaces the form the focus was in.
  useEffect(() => {
    intro.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <p ref={intro} tabIndex={-1} className="text-sm outline-none">
        Save these 10 recovery codes. Each one signs you in once when you do not have your
        authenticator app. They are shown only now. If you lose them, you can make new ones on the
        account security page.
      </p>
      <ul
        aria-label="Recovery codes"
        className="grid gap-x-6 gap-y-1 rounded-md border bg-muted p-4 font-mono text-sm sm:grid-cols-2"
      >
        {codes.map((code) => (
          <li key={code} className="whitespace-nowrap">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => download(text)}>
          <Download />
          Download
        </Button>
        <CopyButton text={text} label="Copy codes" />
      </div>
      <Field orientation="horizontal">
        <Checkbox
          id="recovery-codes-saved"
          checked={saved}
          onCheckedChange={(checked) => setSaved(checked === true)}
        />
        <FieldLabel htmlFor="recovery-codes-saved">I saved these codes</FieldLabel>
      </Field>
      <Button type="button" disabled={!saved} onClick={onDone} className="self-start">
        Continue
      </Button>
    </div>
  );
}
