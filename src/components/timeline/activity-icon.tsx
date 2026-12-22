import { CogIcon, HandshakeIcon, MailIcon, MessageSquareIcon, PhoneIcon, StickyNoteIcon } from "lucide-react";
import type { ActivityType } from "@/lib/leads";

const ICONS = {
  CALL: PhoneIcon,
  EMAIL: MailIcon,
  LINKEDIN: MessageSquareIcon,
  MEETING: HandshakeIcon,
  NOTE: StickyNoteIcon,
  SYSTEM: CogIcon,
} satisfies Record<ActivityType, unknown>;

export function ActivityIcon({ type }: { type: ActivityType }) {
  const Icon = ICONS[type];
  return <Icon aria-hidden className="size-4" />;
}
