"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { orgPath } from "@/lib/routes";

export function SettingsNav({ orgSlug, canManageMembers }: { orgSlug: string; canManageMembers: boolean }) {
  const pathname = usePathname();
  const tabs = [
    { label: "Algemeen", href: orgPath(orgSlug, "instellingen") },
    ...(canManageMembers ? [{ label: "Leden", href: orgPath(orgSlug, "instellingen/leden") }] : []),
    { label: "Prullenbak", href: orgPath(orgSlug, "instellingen/prullenbak") },
  ];
  return (
    <nav aria-label="Instellingen" className="flex gap-1">
      {tabs.map((tab) => {
        const isActive = pathname === tab.href;
        return (
          <Button key={tab.href} asChild size="sm" variant={isActive ? "secondary" : "ghost"}>
            <Link href={tab.href} aria-current={isActive ? "page" : undefined}>
              {tab.label}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
