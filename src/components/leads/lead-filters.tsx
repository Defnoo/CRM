"use client";

import { useTransition } from "react";
import { ChevronDownIcon, SearchIcon, XIcon } from "lucide-react";
import { debounce, useQueryStates } from "nuqs";
import { useOrg } from "@/components/org/org-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { hasLeadFilters, leadFilterParsers } from "@/lib/lead-filters";
import { LEAD_SOURCES, SOURCE_LABELS, type LeadSource } from "@/lib/leads";
import { PERIOD_LABELS } from "@/lib/periods";

/** Filters die alleen het dashboard zet. Hier zijn ze te zien en weg te halen. */
const PERIOD_FILTERS = { binnengekomen: "Binnengekomen", gewonnen: "Gewonnen" } as const;

function MultiFilter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string; color?: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  if (options.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          {label}
          {value.length > 0 && <Badge variant="secondary">{value.length}</Badge>}
          <ChevronDownIcon className="opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 min-w-48">
        {options.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={value.includes(option.value)}
            onSelect={(event) => event.preventDefault()} // open houden om er meer te kiezen
            onCheckedChange={(checked) =>
              onChange(checked ? [...value, option.value] : value.filter((other) => other !== option.value))
            }
          >
            {option.color && (
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: option.color }} />
            )}
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const NO_FILTERS = {
  zoek: null,
  fase: null,
  bron: null,
  eigenaar: null,
  tag: null,
  stap: null,
  binnengekomen: null,
  gewonnen: null,
  pagina: null,
};

/** Filters boven de leadlijst en (`isBoard`) het kanbanbord, dat de fases al als kolommen toont. */
export function LeadFilters({ isBoard = false }: { isBoard?: boolean }) {
  const { options, user, can } = useOrg();
  const [isPending, startTransition] = useTransition();
  const [filters, setFilters] = useQueryStates(leadFilterParsers, { shallow: false, startTransition });
  const isFiltered = hasLeadFilters(filters);
  const onlyMine = filters.eigenaar.length === 1 && filters.eigenaar[0] === user.id;
  // Een ander filter begint weer op de eerste pagina.
  const change = (patch: Parameters<typeof setFilters>[0] & object) => setFilters({ ...patch, pagina: null });

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={isPending}>
      <div className="relative w-full sm:w-64">
        <SearchIcon className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          className="pl-8"
          placeholder="Zoek op naam, bedrijf of e-mail"
          aria-label="Zoek leads"
          value={filters.zoek}
          onChange={(event) =>
            setFilters({ zoek: event.target.value || null, pagina: null }, { limitUrlUpdates: debounce(250) })
          }
        />
      </div>
      {!isBoard && (
        <MultiFilter
          label="Fase"
          options={options.stages.map((stage) => ({ value: stage.id, label: stage.name, color: stage.color }))}
          value={filters.fase}
          onChange={(fase) => change({ fase })}
        />
      )}
      <MultiFilter
        label="Bron"
        options={LEAD_SOURCES.map((value) => ({ value, label: SOURCE_LABELS[value] }))}
        value={filters.bron}
        onChange={(bron) => change({ bron: bron as LeadSource[] })}
      />
      <MultiFilter
        label="Eigenaar"
        options={options.owners.map((owner) => ({ value: owner.id, label: owner.name }))}
        value={filters.eigenaar}
        onChange={(eigenaar) => change({ eigenaar })}
      />
      <MultiFilter
        label="Tag"
        options={options.tags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color }))}
        value={filters.tag}
        onChange={(tag) => change({ tag })}
      />
      {isBoard ? (
        can("lead", "update") && (
          <Button
            variant={onlyMine ? "secondary" : "outline"}
            aria-pressed={onlyMine}
            onClick={() => change({ eigenaar: onlyMine ? null : [user.id] })}
          >
            Alleen mijn leads
          </Button>
        )
      ) : (
        <Button
          variant={filters.stap ? "secondary" : "outline"}
          aria-pressed={!!filters.stap}
          title="Open leads waarvoor geen taak gepland staat"
          onClick={() => change({ stap: filters.stap ? null : "geen" })}
        >
          Zonder volgende stap
        </Button>
      )}
      {!isBoard &&
        (["binnengekomen", "gewonnen"] as const).map((key) => {
          const period = filters[key];
          if (!period) return null;
          const label = `${PERIOD_FILTERS[key]}: ${PERIOD_LABELS[period].toLowerCase()}`;
          return (
            <Button key={key} variant="secondary" title="Filter weghalen" onClick={() => change({ [key]: null })}>
              {label}
              <XIcon aria-label="weghalen" />
            </Button>
          );
        })}
      {isFiltered && (
        <Button variant="ghost" onClick={() => setFilters(NO_FILTERS)}>
          <XIcon />
          Filters wissen
        </Button>
      )}
    </div>
  );
}
