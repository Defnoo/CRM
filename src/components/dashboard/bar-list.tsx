import type { ReactNode } from "react";
import Link from "next/link";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type BarItem = { id: string; label: string; count: number; href: string; icon?: ReactNode };

/**
 * Liggende staafgrafiek als gewone lijst: elke regel is een link naar de leads erachter en toont zelf zijn aantal.
 * Daardoor is er geen losse tabel of grafiekbibliotheek nodig. Eén kleur, want de lengte is de informatie.
 */
export function BarList({ label, items }: { label: string; items: BarItem[] }) {
  const max = Math.max(1, ...items.map((item) => item.count));
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return (
    <ul aria-label={label} className="-mx-2">
      {items.map((item) => (
        <li key={item.id}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href={item.href}
                prefetch={false}
                className="group grid grid-cols-[8.5rem_1fr_3rem] items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                <span aria-hidden className="border-l">
                  <span
                    className="block h-4 rounded-r bg-chart-1 group-hover:brightness-110"
                    style={{ width: `${(item.count / max) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">{item.count.toLocaleString("nl-NL")}</span>
              </Link>
            </TooltipTrigger>
            <TooltipContent>
              {total === 0 ? 0 : Math.round((item.count / total) * 100)}% van {total.toLocaleString("nl-NL")}
            </TooltipContent>
          </Tooltip>
        </li>
      ))}
    </ul>
  );
}
