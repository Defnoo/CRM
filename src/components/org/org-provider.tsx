"use client";

import { createContext, useContext, type ReactNode } from "react";
import { can, type OrgRole, type Permission } from "@/server/auth/permissions";

export type StageOption = { id: string; name: string; color: string; type: "OPEN" | "WON" | "LOST" };
export type LeadOptions = {
  stages: StageOption[];
  owners: { id: string; name: string }[];
  tags: { id: string; name: string; color: string }[];
  lostReasons: { id: string; label: string }[];
};

export type OrgInfo = {
  slug: string;
  timezone: string;
  isArchived: boolean;
  user: { id: string; role: OrgRole; isPlatformAdmin: boolean };
  options: LeadOptions;
};

type OrgValue = OrgInfo & { can: (...permission: Permission) => boolean };

const OrgContext = createContext<OrgValue | null>(null);

/** Gegevens van de huidige organisatie voor de UI. `can` verbergt alleen knoppen; de server beslist. */
export function OrgProvider({ org, children }: { org: OrgInfo; children: ReactNode }) {
  const value: OrgValue = {
    ...org,
    can: (...permission) => (permission[1] === "read" || !org.isArchived) && can(org.user, ...permission),
  };
  return <OrgContext value={value}>{children}</OrgContext>;
}

/** Voor onderdelen die ook buiten een organisatie staan, zoals op /account. */
export function useOptionalOrg(): OrgValue | null {
  return useContext(OrgContext);
}

export function useOrg(): OrgValue {
  const value = useContext(OrgContext);
  if (!value) throw new Error("useOrg hoort binnen een OrgProvider.");
  return value;
}
