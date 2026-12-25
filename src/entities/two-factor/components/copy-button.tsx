"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Copies a text that is also on the screen, and says whether it worked. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={copy}>
        {result === "copied" ? <Check /> : <Copy />}
        {label}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {result === "copied" ? "Copied." : null}
        {result === "failed" ? "Could not copy. Select the text and copy it." : null}
      </span>
    </div>
  );
}
