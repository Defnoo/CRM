"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { disableTwoFactorAction, renewBackupCodesAction } from "@/server/account/actions";
import { BackupCodes } from "./backup-codes";
import { PasswordForm } from "./password-form";
import { TwoFactorSetup } from "./two-factor-setup";

type Step = "setup" | "codes" | "disable";

/** Tweestapsverificatie op de accountpagina. Voor een beheerder verplicht, voor anderen een keuze. */
export function TwoFactorCard({ isEnabled, isRequired }: { isEnabled: boolean; isRequired: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>();
  const [newCodes, setNewCodes] = useState<string[]>();

  function finish(message?: string) {
    setStep(undefined);
    setNewCodes(undefined);
    if (message) toast.success(message);
    router.refresh();
  }

  function renderStep() {
    if (newCodes) return <BackupCodes codes={newCodes} onDone={() => finish()} />;
    if (step === "setup") return <TwoFactorSetup onDone={() => finish("Tweestapsverificatie staat aan")} />;
    if (step === "codes") {
      return <PasswordForm button="Nieuwe codes maken" action={renewBackupCodesAction} onSuccess={setNewCodes} />;
    }
    return (
      <PasswordForm
        button={isRequired ? "Opnieuw instellen" : "Uitzetten"}
        action={disableTwoFactorAction}
        // Een beheerder komt na het verversen vanzelf op de instelpagina.
        onSuccess={() => finish(isRequired ? undefined : "Tweestapsverificatie staat uit")}
      />
    );
  }

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Tweestapsverificatie
          <Badge variant={isEnabled ? "secondary" : "outline"}>{isEnabled ? "Aan" : "Uit"}</Badge>
        </CardTitle>
        <CardDescription>
          Naast je wachtwoord vraagt het inloggen om een code uit een app op je telefoon.
          {isRequired && " Voor een beheerder is dit verplicht."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {step ? (
          <>
            {step === "disable" && isRequired && (
              <p className="text-sm">
                De oude app en herstelcodes werken daarna niet meer. Je stelt meteen de nieuwe in.
              </p>
            )}
            {step === "codes" && !newCodes && <p className="text-sm">Je oude herstelcodes werken daarna niet meer.</p>}
            {renderStep()}
          </>
        ) : isEnabled ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setStep("codes")}>
              Nieuwe herstelcodes
            </Button>
            <Button variant="outline" onClick={() => setStep("disable")}>
              {isRequired ? "Andere telefoon instellen" : "Uitzetten"}
            </Button>
          </div>
        ) : (
          <Button className="justify-self-start" onClick={() => setStep("setup")}>
            Instellen
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
