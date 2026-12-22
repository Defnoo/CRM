"use client";

import { StatusPage } from "@/components/shared/status-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <StatusPage title="Er ging iets mis" action={<Button onClick={reset}>Opnieuw proberen</Button>}>
      Probeer het opnieuw. Blijft dit gebeuren, neem dan contact op met je contactpersoon.
    </StatusPage>
  );
}
