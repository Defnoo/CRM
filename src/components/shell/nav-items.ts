import {
  LayoutDashboardIcon,
  ListTodoIcon,
  SettingsIcon,
  SquareKanbanIcon,
  UploadIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  /** Pad binnen de organisatie, zonder /o/[orgSlug] ervoor. */
  segment: string;
  label: string;
  icon: LucideIcon;
  ownerOnly?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { segment: "dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  { segment: "pipeline", label: "Pipeline", icon: SquareKanbanIcon },
  { segment: "leads", label: "Leads", icon: UsersIcon },
  { segment: "taken", label: "Taken", icon: ListTodoIcon },
  { segment: "import", label: "Import", icon: UploadIcon },
  { segment: "instellingen", label: "Instellingen", icon: SettingsIcon, ownerOnly: true },
];
