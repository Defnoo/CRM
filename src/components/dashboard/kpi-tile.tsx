import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { formatDayRange } from "@/lib/dates";
import { percentChange, type DayRange } from "@/lib/periods";
import { cn } from "@/lib/utils";

/** Eén kengetal. De hele tegel is een link naar de lijst erachter. */
export function KpiTile({
  label,
  value,
  href,
  isAlert = false,
  children,
}: {
  label: string;
  value: number;
  href: string;
  /** Rood: hier moet iemand iets mee. Het label zegt het ook, dus kleur is niet de enige informatie. */
  isAlert?: boolean;
  /** Waarover het getal gaat: de periode, de vergelijking of "Nu". */
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="flex flex-col gap-1 rounded-xl p-4 text-sm ring-1 ring-foreground/10 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="font-medium">{label}</span>
      <span className={cn("text-3xl font-semibold", isAlert && "text-destructive")}>
        {value.toLocaleString("nl-NL")}
      </span>
      <span className="text-muted-foreground">{children}</span>
    </Link>
  );
}

/** "12% meer dan 1 t/m 22 nov (30)" */
export function Comparison({ value, previous, range }: { value: number; previous: number; range: DayRange }) {
  const change = percentChange(value, previous);
  const period = formatDayRange(range.from, range.to);
  if (change === null) return `Geen in ${period}`;
  const amount = `${period} (${previous.toLocaleString("nl-NL")})`;
  if (value === previous) return `Evenveel als ${amount}`;
  const Arrow = value > previous ? ArrowUpIcon : ArrowDownIcon;
  return (
    <>
      <Arrow aria-hidden className="mr-0.5 inline size-3.5 align-[-0.125em]" />
      {Math.abs(change).toLocaleString("nl-NL")}% {value > previous ? "meer" : "minder"} dan {amount}
    </>
  );
}
