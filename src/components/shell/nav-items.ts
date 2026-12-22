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
  /** Alleen zichtbaar voor wie de instellingen mag beheren. */
  settingsOnly?: boolean;
  /** Pagina bestaat al. De rest wordt actief in de fase waarin hij gebouwd wordt. */
  available?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { segment: "dashboard", label: "Dashboard", icon: LayoutDashboardIcon, available: true },
  { segment: "pipeline", label: "Pipeline", icon: SquareKanbanIcon, available: true },
  { segment: "leads", label: "Leads", icon: UsersIcon, available: true },
  { segment: "taken", label: "Taken", icon: ListTodoIcon, available: true },
  { segment: "import", label: "Import", icon: UploadIcon },
  { segment: "instellingen", label: "Instellingen", icon: SettingsIcon, settingsOnly: true, available: true },
];
