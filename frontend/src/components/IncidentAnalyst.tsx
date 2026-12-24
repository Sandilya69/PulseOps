"use client";

import { useState } from "react";
import { api } from "@/lib/axios";
import { isAxiosError } from "axios";

const labels = {
  gemini: "Gemini",
  local: "Local rules",
  fallback: "Local rules · AI unavailable",
  insufficient: "Insufficient data",
};
export type Analysis = {
  generatedAt: string;
  source: keyof typeof labels;
  summary: string;
  possibleCauses: string[];
  nextSteps: string[];
  evidence: {
    status: string;
    failed: number;
    p95Ms: number | null;
    samples: {
      at: string;
      http: number | null;
      ms: number | null;
      result: string;
    }[];
  };
};
type Props = {
  orgId: string;
  incidentId: string;
  linked: boolean;
  canRespond: boolean;
  status: string;
  analysis?: Analysis | null;
  onResult: (report: Analysis) => void;
};

export function IncidentAnalyst({
  orgId,
  incidentId,
  linked,
  canRespond,
  status,
  analysis,
  onResult,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const response = await api.post<{ data: Analysis }>(
        `/organizations/${orgId}/incidents/${incidentId}/analysis`,
      );
      onResult(response.data.data);
    } catch (err) {
      const code = isAxiosError(err) && err.response?.status;
      setError(
        code === 429
          ? "Please wait a minute before retrying."
          : code === 409
            ? "Incident changed. Reopen it to load the latest details."
            : "Could not refresh analysis. Check your access and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const e = analysis?.evidence;
  return (
    <section
      aria-label="AI Incident Analyst"
      className="rounded-xl border border-[#ddd5c9] bg-[#fffdfa] p-5 text-sm text-[#484039] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-[#25231f]">
          AI Incident Analyst
        </h3>
        {linked && canRespond && (
          <button
            type="button"
            disabled={busy}
            onClick={refresh}
            className="rounded-lg bg-[#6d2638] px-3 py-2 font-semibold text-[#fffdfa] hover:bg-[#531b2a] disabled:opacity-60"
          >
            {busy
              ? "Analyzing…"
              : analysis
                ? "Refresh analysis"
                : "Analyze checks"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-rose-800">
          {error}
        </p>
      )}
      {!linked && (
        <p>No API linked. Review the incident timeline for context.</p>
      )}
      {linked && !analysis && (
        <p>No report yet. Analysis uses up to 30 recent monitor checks.</p>
      )}
      {analysis && e && (
        <>
          <div className="flex flex-wrap gap-3 text-xs text-[#6d2638]">
            <span>{labels[analysis.source]}</span>
            <time dateTime={analysis.generatedAt}>
              {new Date(analysis.generatedAt).toUTCString()}
            </time>
          </div>
          {e.status !== status && (
            <p className="text-amber-900">Status changed since this report.</p>
          )}
          <p
            aria-live="polite"
            className="leading-relaxed break-words text-[#25231f]"
          >
            {analysis.summary}
          </p>
          {analysis.possibleCauses.length > 0 && (
            <div>
              <h4 className="font-semibold text-amber-900">Possible causes</h4>
              <ul className="mt-1 list-disc pl-5 break-words">
                {analysis.possibleCauses.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h4 className="font-semibold text-[#6d2638]">
              Troubleshooting steps
            </h4>
            <ol className="mt-1 space-y-1 list-decimal pl-5 break-words">
              {analysis.nextSteps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
          {!!e.samples.length && (
            <details className="border-t border-[#ddd5c9] pt-3">
              <summary className="cursor-pointer">
                Monitor checks · {e.failed}/{e.samples.length} failed{" "}
                {e.p95Ms !== null && `· p95 ${e.p95Ms} ms`}
              </summary>
              <table className="mt-3 w-full text-left text-xs">
                <thead>
                  <tr>
                    <th>Time (UTC)</th>
                    <th>Result</th>
                    <th>Latency</th>
                  </tr>
                </thead>
                <tbody>
                  {e.samples.map((s, i) => (
                    <tr key={i} className="border-t border-[#eee9e0]">
                      <td className="py-2">
                        {s.at.slice(5, 19).replace("T", " ")}
                      </td>
                      <td>
                        {s.http} {s.result}
                      </td>
                      <td>{s.ms === null ? "—" : s.ms + " ms"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </>
      )}
    </section>
  );
}
