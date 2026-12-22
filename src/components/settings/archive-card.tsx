"use client";

import { useState } from "react";
import { ArchiveIcon, ArchiveRestoreIcon } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAction } from "@/hooks/use-action";
import { archiveOrganizationAction } from "@/server/organizations/actions";

export function ArchiveCard({ orgSlug, name, isArchived }: { orgSlug: string; name: string; isArchived: boolean }) {
  const { run, isPending } = useAction({ toastErrors: true });
  const [isConfirming, setIsConfirming] = useState(false);

  function setArchived(archived: boolean) {
    run(
      () => archiveOrganizationAction(orgSlug, { archived }),
      () => {
        setIsConfirming(false);
        toast.success(archived ? `${name} is gearchiveerd` : `${name} is weer actief`);
      },
    );
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>{isArchived ? "Gearchiveerd" : "Archiveren"}</CardTitle>
        <CardDescription>
          {isArchived
            ? "Haal de organisatie terug om er weer in te kunnen werken."
            : "Voor een klant waar je niet meer voor werkt. Iedereen kan alles nog bekijken, maar niets meer wijzigen. Terughalen kan altijd."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isArchived ? (
          <Button variant="outline" disabled={isPending} onClick={() => setArchived(false)}>
            <ArchiveRestoreIcon />
            Terughalen uit archief
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setIsConfirming(true)}>
            <ArchiveIcon />
            Organisatie archiveren
          </Button>
        )}
      </CardContent>
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{name} archiveren?</AlertDialogTitle>
            <AlertDialogDescription>
              Ook klantmedewerkers kunnen dan niets meer wijzigen. In de wisselaar staat de organisatie voortaan onder
              “Gearchiveerd”. De prullenbak wordt nog wel na 30 dagen geleegd.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuleren</AlertDialogCancel>
            <Button disabled={isPending} onClick={() => setArchived(true)}>
              {isPending ? "Bezig…" : "Archiveren"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
