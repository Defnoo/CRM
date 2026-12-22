import type { LeadSource } from "@/lib/leads";

export type LeadProfileData = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  company: string | null;
  jobTitle: string | null;
  email: string | null;
  phone: string | null;
  phoneE164: string | null;
  linkedinUrl: string | null;
  website: string | null;
  source: LeadSource;
  sourceDetail: string | null;
  ownerId: string;
  notes: string | null;
  receivedAt: Date;
  stageId: string;
  lostReason: string | null;
  tags: string[];
};
