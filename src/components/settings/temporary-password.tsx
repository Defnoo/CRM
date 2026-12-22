"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Toont een tijdelijk wachtwoord precies één keer. Sluiten kan alleen bewust, via de knop. */
export function TemporaryPasswordDialog({
  name,
  password,
  onClose,
}: {
  name: string;
  password: string;
  onClose: () => void;
}) {
  const [isCopied, setIsCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setIsCopied(true);
    } catch {
      toast.error("Kopiëren is niet gelukt. Selecteer het wachtwoord en kopieer het zelf.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        onInteractOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Tijdelijk wachtwoord voor {name}</DialogTitle>
          <DialogDescription>
            Je ziet dit wachtwoord maar één keer. Geef het persoonlijk door, bij voorkeur niet per e-mail. Bij het
            inloggen moet {name} meteen een eigen wachtwoord kiezen.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <code
            data-testid="tijdelijk-wachtwoord"
            className="flex-1 rounded-md border bg-muted px-3 py-2 text-center text-base select-all"
          >
            {password}
          </code>
          <Button variant="outline" size="icon" onClick={copy} aria-label="Wachtwoord kopiëren">
            {isCopied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button>Ik heb het wachtwoord bewaard</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
