import {
  LayoutDashboardIcon,
  ListTodoIcon,
  SettingsIcon,
  SquareKanbanIcon,
  UploadIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/server/auth/permissions";

export type NavItem = {
  /** Pad binnen de organisatie, zonder /o/[orgSlug] ervoor. */
  segment: string;
  label: string;
  icon: LucideIcon;
  /** Alleen zichtbaar voor wie dit mag; zonder waarde voor elk lid. */
  permission?: Permission;
};

export const NAV_ITEMS: NavItem[] = [
  { segment: "dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  { segment: "pipeline", label: "Pipeline", icon: SquareKanbanIcon },
  { segment: "leads", label: "Leads", icon: UsersIcon },
  { segment: "taken", label: "Taken", icon: ListTodoIcon },
  { segment: "import", label: "Import", icon: UploadIcon, permission: ["import", "create"] },
  { segment: "instellingen", label: "Instellingen", icon: SettingsIcon, permission: ["settings", "manage"] },
];
