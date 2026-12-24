import { afterEach, expect, it, vi } from "vitest";
import { collectEvidence, generateReport } from "./incidentAnalyst";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const incident = {
  title: "API Alert: secret (latency)",
  triggeredAt: new Date(),
  severity: "high",
  status: "triggered",
} as const;
const check = {
  checkedAt: new Date(),
  responseTimeMs: 2400,
  statusCode: 503,
  isSuccess: false,
  errorMessage: "ENOTFOUND secret",
};
it.each([
  [503, "upstream"],
  [null, "resolution"],
  [200, "Queueing"],
] as const)("triages status %s offline", async (statusCode, expected) => {
  vi.stubEnv("GEMINI_API_KEY", "");
  const evidence = collectEvidence(incident, [
    { ...check, statusCode, isSuccess: statusCode === 200 },
  ]);
  const result = await generateReport(evidence);
  expect(result.source).toBe("local");
  expect(result.possibleCauses[0]).toContain(expected);
  expect(result.nextSteps.length).toBeGreaterThan(0);
});
it("does not send empty samples", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  expect((await generateReport(collectEvidence(incident, []))).source).toBe(
    "insufficient",
  );
  expect(request).not.toHaveBeenCalled();
});
it("accepts structured provider output and omits raw messages and names", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test").stubEnv("GEMINI_MODEL", "test");
  const report = {
    summary: "One failed check",
    possibleCauses: ["DNS issue"],
    nextSteps: ["Check resolver"],
  };
  const request = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify(report) }] },
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", request);
  expect(
    await generateReport(
      collectEvidence(incident, [{ ...check, statusCode: null }]),
    ),
  ).toEqual({ source: "gemini", ...report });
  expect(request.mock.calls[0][1].body).not.toContain("secret");
});
it("falls back for invalid output and timeouts", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test").stubEnv("GEMINI_MODEL", "test");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockRejectedValueOnce(new Error("timeout")),
  );
  for (let i = 0; i < 2; i++)
    expect(
      (await generateReport(collectEvidence(incident, [check]))).source,
    ).toBe("fallback");
});
