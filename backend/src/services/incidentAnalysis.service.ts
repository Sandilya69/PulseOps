import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { ApiError } from "../middleware/errorHandler.middleware";
import { collectEvidence, generateReport } from "./incidentAnalyst";

async function generateAndSave(orgId: string, id: string) {
  const incident = await prisma.incident.findFirst({
    where: { id, orgId },
    select: {
      title: true,
      severity: true,
      status: true,
      apiId: true,
      triggeredAt: true,
      resolvedAt: true,
      updatedAt: true,
      analysis: true,
    },
  });
  if (!incident) throw ApiError.notFound("Incident");

  // Anchor completed incidents at resolution so later outages cannot contaminate them.
  const end = incident.resolvedAt ?? new Date();
  const checks = incident.apiId
    ? await prisma.apiCheck.findMany({
        where: {
          apiId: incident.apiId,
          api: { orgId },
          checkedAt: {
            gte: new Date(incident.triggeredAt.getTime() - 15 * 60_000),
            lte: end,
          },
        },
        select: {
          checkedAt: true,
          responseTimeMs: true,
          statusCode: true,
          isSuccess: true,
          errorMessage: true,
        },
        orderBy: { checkedAt: "desc" },
        take: 30,
      })
    : [];
  const evidence = collectEvidence(incident, checks);
  const result = await generateReport(evidence);
  const analysis = {
    ...result,
    evidence,
    generatedAt: new Date().toISOString(),
  };

  // Do not overwrite a newer snapshot or a status change from another worker.
  const saved = await prisma.incident.updateMany({
    where: {
      id,
      orgId,
      updatedAt: incident.updatedAt,
      analysis: { equals: incident.analysis ?? Prisma.DbNull },
    },
    data: { analysis },
  });
  if (!saved.count)
    throw ApiError.conflict(
      "Incident changed. Reopen it to see the latest data.",
    );
  return analysis;
}

const pending = new Map<string, ReturnType<typeof generateAndSave>>();

export function analyzeIncident(orgId: string, id: string) {
  const key = orgId + ":" + id;
  const existing = pending.get(key);
  if (existing) return existing;
  const request = generateAndSave(orgId, id).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
