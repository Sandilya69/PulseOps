import { z } from "zod";
import type { ApiCheck, Incident } from "@prisma/client";

type Check = Pick<
  ApiCheck,
  "statusCode" | "responseTimeMs" | "isSuccess" | "checkedAt" | "errorMessage"
>;
type Context = Pick<Incident, "severity" | "status" | "triggeredAt" | "title">;

function failureType(check: Check) {
  if (check.isSuccess) return "success";
  if (check.statusCode) return "http";
  const message = check.errorMessage ?? "";
  if (/timeout|ETIMEDOUT|timed out/i.test(message)) return "timeout";
  if (/ENOTFOUND|EAI_AGAIN/i.test(message)) return "dns";
  if (/ECONNREFUSED/i.test(message)) return "refused";
  if (/certificate|TLS|SSL/i.test(message)) return "tls";
  return "network";
}

export function collectEvidence(incident: Context, newestFirst: Check[]) {
  // Only derived categories and measurements leave the backend.
  const trigger = incident.title.match(
    /^API Alert: .* \((downtime|latency|error_rate|status_code)\)$/,
  )?.[1];
  const samples = newestFirst
    .map((check) => ({
      at: check.checkedAt.toISOString(),
      http: check.statusCode || null,
      ms: check.responseTimeMs,
      result: failureType(check),
    }))
    .reverse();
  const times = samples
    .flatMap((s) => (s.ms === null ? [] : [s.ms]))
    .sort((a, b) => a - b);
  return {
    trigger: trigger ?? "unspecified",
    severity: incident.severity,
    status: incident.status,
    triggeredAt: incident.triggeredAt.toISOString(),
    samples,
    failed: samples.filter((s) => s.result !== "success").length,
    p95Ms: times[Math.ceil(times.length * 0.95) - 1] ?? null,
  };
}

type Evidence = ReturnType<typeof collectEvidence>;
const items = z.array(z.string().trim().min(1).max(300)).min(1).max(4);
const report = z
  .object({
    summary: z.string().trim().min(1).max(600),
    possibleCauses: items,
    nextSteps: items,
  })
  .strict();

function localReport(evidence: Evidence) {
  const { samples, failed, p95Ms } = evidence;
  const lastFailure = [...samples]
    .reverse()
    .find((s) => s.result !== "success");
  const description = lastFailure?.http
    ? "HTTP " + lastFailure.http
    : lastFailure?.result;
  const summary =
    failed +
    " of " +
    samples.length +
    " checks failed." +
    (description ? " Latest failure: " + description + "." : "") +
    (p95Ms !== null ? " Sample p95 was " + p95Ms + " ms." : "");
  const advice = (cause: string, ...nextSteps: string[]) => ({
    summary,
    possibleCauses: [cause],
    nextSteps,
  });
  if (lastFailure && !lastFailure.http) {
    const reasons = {
      dns: "Name resolution may be failing.",
      tls: "The certificate chain or hostname may be invalid.",
      refused: "The target may have stopped listening on its configured port.",
      timeout:
        "A slow dependency or network path may be exhausting the timeout.",
    };
    return advice(
      reasons[lastFailure.result as keyof typeof reasons] ??
        "The service may be unreachable.",
      "Compare DNS, TLS and connection timing from the monitor and service networks.",
      "Check target health and upstream timeouts at the failure time.",
    );
  }
  if ((lastFailure?.http ?? 0) >= 500) {
    return advice(
      "The application or an upstream dependency may be unhealthy.",
      "Match the failed checks to gateway and application logs.",
      "Compare dependency error rates and deployment times with the first failure.",
    );
  }
  if (lastFailure) {
    return advice(
      "The monitor request or expected status codes may differ from the API contract.",
      "Check the configured method, path and expected codes.",
      "Review authentication and rate-limit logs.",
    );
  }
  if (evidence.trigger === "latency") {
    return advice(
      "Queueing or a slow upstream service may be increasing response times.",
      "Compare these timings with the alert threshold and normal traffic.",
      "Inspect slow traces for database waits and downstream calls.",
    );
  }
  return advice(
    "The sampled checks show no failures. An earlier transient issue is possible.",
    "Compare the incident time with the alert history and application traces.",
  );
}

const stringArray = { type: "array", items: { type: "string" } };
const responseJsonSchema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    possibleCauses: stringArray,
    nextSteps: stringArray,
  },
  required: ["summary", "possibleCauses", "nextSteps"],
};

async function requestReport(evidence: Evidence, key: string, model: string) {
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text:
                "Triage these API checks for an on-call engineer. Summarize observed impact with counts and timing in under 500 characters. " +
                "Give 1-3 possible causes as hypotheses and 1-4 prioritized read-only diagnostic steps, each under 250 characters. " +
                "Use only supplied evidence. Sample p95 is not a baseline. Never invent logs, affected users, deployments or confirmed causes. No commands or links.",
            },
          ],
        },
        contents: [
          { role: "user", parts: [{ text: JSON.stringify(evidence) }] },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema,
        },
      }),
    },
  );
  if (!response.ok) throw new Error("Provider unavailable");
  const payload = z
    .object({
      candidates: z
        .array(
          z.object({
            finishReason: z.literal("STOP"),
            content: z.object({
              parts: z.array(
                z.object({ text: z.string(), thought: z.boolean().optional() }),
              ),
            }),
          }),
        )
        .nonempty(),
    })
    .parse(await response.json());
  const text = payload.candidates[0].content.parts
    .filter((part) => !part.thought)
    .map((part) => part.text)
    .join("");
  return report.parse(JSON.parse(text));
}

export async function generateReport(evidence: Evidence) {
  const { GEMINI_API_KEY: key, GEMINI_MODEL: model } = process.env;
  if (!evidence.samples.length) {
    return {
      source: "insufficient",
      summary: "No monitor checks in the incident window.",
      possibleCauses: [],
      nextSteps: ["Verify the linked API and review its check history."],
    };
  }
  if (key && model) {
    try {
      return {
        source: "gemini",
        ...(await requestReport(evidence, key, model)),
      };
    } catch {
      return { source: "fallback", ...localReport(evidence) };
    }
  }
  return { source: "local", ...localReport(evidence) };
}
