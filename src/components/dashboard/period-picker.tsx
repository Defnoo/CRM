import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatDayRange } from "@/lib/dates";
import { PERIOD_LABELS, PERIODS, type DayRange, type Period } from "@/lib/periods";

export function PeriodPicker({ href, period, range }: { href: string; period: Period; range: DayRange }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <nav aria-label="Periode" className="flex gap-1">
        {PERIODS.map((option) => (
          <Button key={option} asChild size="sm" variant={option === period ? "secondary" : "ghost"}>
            <Link
              href={`${href}?periode=${option}`}
              aria-current={option === period ? "page" : undefined}
              prefetch={false}
              scroll={false}
            >
              {PERIOD_LABELS[option]}
            </Link>
          </Button>
        ))}
      </nav>
      <p className="text-sm text-muted-foreground">{formatDayRange(range.from, range.to)}</p>
    </div>
  );
}
