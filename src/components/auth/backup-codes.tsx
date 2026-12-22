"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Toont herstelcodes precies één keer. */
export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setIsCopied(true);
    } catch {
      toast.error("Kopiëren is niet gelukt. Selecteer de codes en kopieer ze zelf.");
    }
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm">
        Bewaar deze herstelcodes, bijvoorbeeld in je wachtwoordmanager. Ben je je telefoon kwijt, dan log je met zo’n
        code in. Elke code werkt één keer. <strong>Je ziet ze alleen nu.</strong>
      </p>
      <ul aria-label="Herstelcodes" className="grid grid-cols-2 gap-1 rounded-md border bg-muted p-3 font-mono text-sm">
        {codes.map((code) => (
          <li key={code} className="text-center select-all">
            {code}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={copy}>
          {isCopied ? <CheckIcon /> : <CopyIcon />}
          Codes kopiëren
        </Button>
        <Button onClick={onDone}>Ik heb de codes bewaard</Button>
      </div>
    </div>
  );
}
