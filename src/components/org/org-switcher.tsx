"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import { initials } from "@/components/shared/initials";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { ROLE_LABELS } from "@/lib/constants";
import { switchTargetPath } from "@/lib/routes";
import type { OrgRole } from "@/server/auth/permissions";
import { CreateOrgDialog } from "./create-org-dialog";

const SEARCH_FROM = 6;

export type SwitcherOrganization = { slug: string; name: string; role: OrgRole; isArchived: boolean };

function OrgBadge({ name }: { name: string }) {
  return (
    <div
      aria-hidden
      className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground"
    >
      {initials(name)}
    </div>
  );
}

function OrgLabel({ name, caption }: { name: string; caption: string }) {
  return (
    <div className="grid flex-1 text-left text-sm leading-tight">
      <span className="truncate font-medium">{name}</span>
      <span className="truncate text-xs text-muted-foreground">{caption}</span>
    </div>
  );
}

/** Wisselen is gewoon navigeren: de url bepaalt de organisatie, dus tabbladen beïnvloeden elkaar niet. */
export function OrgSwitcher({
  organizations,
  currentSlug,
  canCreate,
}: {
  organizations: SwitcherOrganization[];
  currentSlug?: string;
  canCreate: boolean;
}) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const current = organizations.find((organization) => organization.slug === currentSlug);
  const label = (
    <>
      <OrgBadge name={current?.name ?? "Lead-CRM"} />
      <OrgLabel
        name={current?.name ?? "Lead-CRM"}
        caption={
          current ? ROLE_LABELS[current.role] : organizations.length ? "Kies een organisatie" : "Geen organisatie"
        }
      />
    </>
  );

  // Eén organisatie en niets te kiezen: geen uitklapmenu.
  if (!canCreate && organizations.length <= 1) {
    const only = organizations[0];
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton size="lg" asChild>
            <Link href={only ? switchTargetPath("/", only.slug, only.role) : "/"}>{label}</Link>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }

  const needle = query.trim().toLocaleLowerCase("nl");
  const matches = organizations.filter((organization) => organization.name.toLocaleLowerCase("nl").includes(needle));
  const active = matches.filter((organization) => !organization.isArchived);
  const archived = matches.filter((organization) => organization.isArchived);

  const renderItem = (organization: SwitcherOrganization) => (
    <DropdownMenuItem key={organization.slug} asChild>
      {/* Niet vooraf laden: het openen van een organisatie legt "laatst gebruikt" vast. */}
      <Link href={switchTargetPath(pathname, organization.slug, organization.role)} prefetch={false}>
        <OrgBadge name={organization.name} />
        <OrgLabel name={organization.name} caption={ROLE_LABELS[organization.role]} />
        {organization.slug === currentSlug && <CheckIcon className="size-4" aria-label="Huidige organisatie" />}
      </Link>
    </DropdownMenuItem>
  );

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu onOpenChange={() => setQuery("")}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" aria-label="Organisatie wisselen">
              {label}
              <ChevronsUpDownIcon className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="max-h-(--radix-dropdown-menu-content-available-height) min-w-64"
          >
            {organizations.length >= SEARCH_FROM && (
              <div className="p-1">
                <Input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  // Anders vangt het menu de letters af om naar een item te springen.
                  onKeyDown={(event) => {
                    if (!["ArrowDown", "ArrowUp", "Escape", "Tab"].includes(event.key)) event.stopPropagation();
                  }}
                  placeholder="Zoek organisatie…"
                  aria-label="Zoek organisatie"
                />
              </div>
            )}
            {active.map(renderItem)}
            {matches.length === 0 && organizations.length > 0 && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">Geen organisatie gevonden</p>
            )}
            {archived.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Gearchiveerd</DropdownMenuLabel>
                {archived.map(renderItem)}
              </>
            )}
            {canCreate && (
              <>
                {organizations.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setIsCreating(true)}>
                  <PlusIcon />
                  Nieuwe organisatie
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {canCreate && <CreateOrgDialog open={isCreating} onOpenChange={setIsCreating} />}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
