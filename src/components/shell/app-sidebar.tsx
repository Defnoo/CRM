"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { OrgSwitcher, type SwitcherOrganization } from "@/components/org/org-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { orgPath } from "@/lib/routes";
import { NAV_ITEMS } from "./nav-items";
import { UserMenu } from "./user-menu";

export type AppSidebarProps = {
  user: { name: string; email: string; isPlatformAdmin: boolean };
  organizations: SwitcherOrganization[];
  /** Ontbreekt op pagina's buiten een organisatie, zoals /account. */
  current?: { slug: string; canManageSettings: boolean; dueTaskCount: number };
};

export function AppSidebar({ user, organizations, current }: AppSidebarProps) {
  const pathname = usePathname();
  const items = current ? NAV_ITEMS.filter((item) => !item.settingsOnly || current.canManageSettings) : [];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <OrgSwitcher organizations={organizations} currentSlug={current?.slug} canCreate={user.isPlatformAdmin} />
      </SidebarHeader>

      <SidebarContent>
        {current && (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((item) => {
                  const href = orgPath(current.slug, item.segment);
                  return (
                    <SidebarMenuItem key={item.segment}>
                      {item.available ? (
                        <SidebarMenuButton
                          asChild
                          tooltip={item.label}
                          isActive={pathname === href || pathname.startsWith(`${href}/`)}
                        >
                          <Link href={href}>
                            <item.icon />
                            <span>{item.label}</span>
                          </Link>
                        </SidebarMenuButton>
                      ) : (
                        <SidebarMenuButton disabled tooltip={`${item.label} (binnenkort)`}>
                          <item.icon />
                          <span>{item.label}</span>
                          <span className="ml-auto text-xs text-muted-foreground">binnenkort</span>
                        </SidebarMenuButton>
                      )}
                      {item.segment === "taken" && current.dueTaskCount > 0 && (
                        <SidebarMenuBadge
                          className="bg-destructive/10 text-destructive"
                          title="Jouw taken voor vandaag en achterstallig"
                        >
                          <span className="sr-only">Vandaag en achterstallig: </span>
                          {current.dueTaskCount > 99 ? "99+" : current.dueTaskCount}
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        <UserMenu user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
