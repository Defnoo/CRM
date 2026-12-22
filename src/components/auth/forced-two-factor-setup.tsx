"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TwoFactorSetup } from "./two-factor-setup";

/** De verplichte instelling bij de eerste login van een beheerder; daarna door naar de app. */
export function ForcedTwoFactorSetup({ isEnabled }: { isEnabled: boolean }) {
  // Next.js ververst de pagina zodra tweestapsverificatie aanstaat (nieuwe sessiecookie). De herstelcodes moeten dan
  // blijven staan, dus alleen de stand bij het openen telt.
  const [wasEnabled] = useState(isEnabled);
  // Volledige navigatie, zodat er niets van vóór de nieuwe sessie in het geheugen blijft.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  const openApp = () => window.location.assign("/");

  if (!wasEnabled) return <TwoFactorSetup onDone={openApp} />;
  return (
    <div className="grid gap-4">
      <p className="text-sm">Tweestapsverificatie staat al aan.</p>
      <Button onClick={openApp}>Naar de app</Button>
    </div>
  );
}
