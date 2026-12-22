import {
  CalendarDaysIcon,
  CircleEllipsisIcon,
  GlobeIcon,
  HandshakeIcon,
  IdCardIcon,
  MegaphoneIcon,
  type LucideIcon,
} from "lucide-react";
import { SOURCE_LABELS, type LeadSource } from "@/lib/leads";

const ICONS: Record<LeadSource, LucideIcon> = {
  LINKEDIN: IdCardIcon,
  COLD_OUTREACH: MegaphoneIcon,
  REFERRAL: HandshakeIcon,
  WEBSITE: GlobeIcon,
  EVENT: CalendarDaysIcon,
  OTHER: CircleEllipsisIcon,
};

export function SourceIcon({ source }: { source: LeadSource }) {
  const Icon = ICONS[source];
  return (
    <span title={`Bron: ${SOURCE_LABELS[source]}`}>
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">Bron: {SOURCE_LABELS[source]}</span>
    </span>
  );
}
