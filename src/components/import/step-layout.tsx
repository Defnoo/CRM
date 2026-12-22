"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { CheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const STEPS = ["Bestand", "Kolommen", "Standaardwaarden", "Controle", "Importeren"] as const;

export function Stepper({ current }: { current: number }) {
  return (
    <ol aria-label="Stappen" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {STEPS.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? "step" : undefined}
          className={cn(
            "flex items-center gap-2",
            index === current ? "font-medium" : "text-muted-foreground max-sm:[&>span:last-child]:sr-only",
          )}
        >
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full border text-xs",
              index === current && "border-primary bg-primary text-primary-foreground",
            )}
          >
            {index < current ? <CheckIcon aria-label="klaar" className="size-3.5" /> : index + 1}
          </span>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}

type StepProps = {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  onBack?: () => void;
  /** De hoofdknop onderaan. */
  next?: { label: string; onClick: () => void; disabled?: boolean };
  isBusy?: boolean;
};

/** Kop, inhoud en knoppen van één stap. De kop krijgt de focus, zodat een schermlezer de nieuwe stap voorleest. */
export function StepLayout({ title, description, children, onBack, next, isBusy = false }: StepProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), [title]);
  return (
    // grid-cols-1: een brede tabel scrolt dan zelf in plaats van de pagina op te rekken.
    <section className="grid grid-cols-1 gap-4">
      <div className="grid gap-1">
        <h2 ref={heading} tabIndex={-1} className="text-lg font-medium outline-none">
          {title}
        </h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
      {(onBack || next) && (
        <div className="sticky bottom-0 z-10 flex gap-2 bg-background py-3">
          {onBack && (
            <Button variant="outline" onClick={onBack} disabled={isBusy}>
              Vorige
            </Button>
          )}
          {next && (
            <Button onClick={next.onClick} disabled={isBusy || next.disabled}>
              {next.label}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
