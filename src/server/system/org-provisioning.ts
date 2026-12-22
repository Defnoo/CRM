import "server-only";
import { basePrisma } from "@/server/db/client";
import { setTenant } from "@/server/db/tenant-client";
import { createRecorder } from "@/server/recorder";
import { DEFAULT_LOST_REASONS, DEFAULT_PIPELINE_NAME, DEFAULT_STAGES } from "./organization-defaults";

/**
 * Maakt een organisatie met eigenaar, pipeline, fases en verliesredenen, alles in één transactie.
 * Er kan dus nooit een organisatie zonder fases bestaan. De aanroeper controleert de rechten.
 */
export async function provisionOrganization(input: {
  name: string;
  slug: string;
  ownerUserId: string;
}): Promise<{ id: string; slug: string }> {
  return basePrisma().$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: { name: input.name, slug: input.slug },
      select: { id: true, slug: true },
    });
    const organizationId = organization.id;
    await tx.member.create({ data: { organizationId, userId: input.ownerUserId, role: "owner" } });

    // Vanaf hier bedrijfstabellen: RLS vraagt om de organisatie.
    await setTenant(tx, { organizationId, role: "owner" });
    const pipeline = await tx.pipeline.create({
      data: { organizationId, name: DEFAULT_PIPELINE_NAME, isDefault: true },
      select: { id: true },
    });
    await tx.pipelineStage.createMany({
      data: DEFAULT_STAGES.map((stage, order) => ({ ...stage, organizationId, pipelineId: pipeline.id, order })),
    });
    await tx.lostReason.createMany({
      data: DEFAULT_LOST_REASONS.map((label, order) => ({ organizationId, label, order })),
    });
    const record = createRecorder(tx, organizationId, { type: "USER", userId: input.ownerUserId });
    await record({
      action: "organization.created",
      entityType: "Organization",
      entityId: organizationId,
      changes: { name: [null, input.name], slug: [null, input.slug] },
    });
    return organization;
  });
}
