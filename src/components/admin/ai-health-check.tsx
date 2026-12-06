"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { HeartPulse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

interface HealthResult {
  provider: string;
  keyIndex: number;
  present: boolean;
  reachable: boolean;
  status: number | null;
  latencyMs: number;
  cooldownRemainingMs: number;
  reason: string | null;
  error: string | null;
  errorMessage: string | null;
}

interface SmtpHealth {
  configured: boolean;
  reachable: boolean;
  latencyMs: number;
  errorMessage: string | null;
}

function formatCooldown(ms: number): string {
  if (ms <= 0) return "-";
  const minutes = Math.ceil(ms / 60_000);
  return `${minutes} min`;
}

const ERROR_LABELS: Record<string, string> = {
  invalid_key: "Invalid key",
  region_unavailable: "Unavailable from this server's network (region/IPv6)",
  missing_key: "Missing key",
  timeout: "Timeout",
  network: "Network error",
  http_error: "Request failed",
  rate_limited: "Rate limited",
  daily_limit: "Daily limit",
};

export function AiHealthCheck() {
  const t = useTranslations("AdminAnalytics");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<HealthResult[] | null>(null);
  const [smtp, setSmtp] = useState<SmtpHealth | null>(null);
  const [error, setError] = useState(false);

  async function run() {
    if (running) return;
    setRunning(true);
    setError(false);
    try {
      const response = await fetch("/api/admin/ai-health", { method: "POST" });
      if (!response.ok) throw new Error("http");
      const payload = (await response.json()) as {
        results?: HealthResult[];
        smtp?: SmtpHealth;
      };
      setResults(payload.results ?? []);
      setSmtp(payload.smtp ?? null);
    } catch {
      setError(true);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-border/70 bg-background/60 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold">{t("aiHealthTitle")}</p>
          <p className="text-[10px] text-muted-foreground">{t("aiHealthDesc")}</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void run()} disabled={running}>
          {running ? <Spinner /> : <HeartPulse className="h-3.5 w-3.5" />}
          {running ? t("aiHealthRunning") : t("aiHealthButton")}
        </Button>
      </div>
      {error ? <p className="mt-2 text-[11px] text-destructive">{t("aiHealthError")}</p> : null}
      {results ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[540px] text-start text-[11px]">
            <thead>
              <tr className="border-b border-border/60 text-[9px] uppercase tracking-wide text-muted-foreground">
                <th className="px-2 py-1.5 text-start font-medium">{t("aiHealthProvider")}</th>
                <th className="px-2 py-1.5 text-start font-medium">{t("aiHealthKey")}</th>
                <th className="px-2 py-1.5 text-start font-medium">{t("aiHealthPresent")}</th>
                <th className="px-2 py-1.5 text-start font-medium">{t("aiHealthStatus")}</th>
                <th className="px-2 py-1.5 text-end font-medium">{t("aiHealthLatency")}</th>
                <th className="px-2 py-1.5 text-start font-medium">{t("aiHealthCooldown")}</th>
              </tr>
            </thead>
            <tbody>
              {results.map((result) => (
                <tr
                  key={`${result.provider}:${result.keyIndex}`}
                  className="border-b border-border/40 last:border-0"
                >
                  <td className="px-2 py-1.5 font-medium">{result.provider}</td>
                  <td className="numeric px-2 py-1.5 text-muted-foreground">{result.keyIndex}</td>
                  <td className="px-2 py-1.5">
                    <span className={result.present ? "text-status-inRange" : "text-muted-foreground"}>
                      {result.present ? t("aiHealthYes") : t("aiHealthNo")}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">
                    {result.reachable ? (
                      <span className="text-status-inRange">{result.status ?? 200}</span>
                    ) : (
                      <span className={result.error === "region_unavailable" ? "text-status-high" : "text-destructive"}>
                        {result.error ? (ERROR_LABELS[result.error] ?? result.error) : (result.status ?? "error")}
                      </span>
                    )}
                    {result.errorMessage ? (
                      <p
                        dir="ltr"
                        className="mt-0.5 max-w-[360px] whitespace-pre-wrap break-words text-[9px] leading-4 text-muted-foreground"
                        title={result.errorMessage}
                      >
                        {result.errorMessage}
                      </p>
                    ) : null}
                  </td>
                  <td className="numeric px-2 py-1.5 text-end">
                    {result.present ? `${result.latencyMs} ms` : "-"}
                  </td>
                  <td className="px-2 py-1.5 text-muted-foreground">
                    {formatCooldown(result.cooldownRemainingMs)}
                    {result.reason ? ` · ${result.reason}` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {smtp ? (
        <div className="mt-3 rounded-lg border border-border/60 bg-background/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <span className="font-semibold">{t("smtpLabel")}</span>
            {!smtp.configured ? (
              <span className="text-muted-foreground">{t("smtpNotConfigured")}</span>
            ) : smtp.reachable ? (
              <span className="text-status-inRange">{t("smtpOk")}</span>
            ) : (
              <span className="text-destructive">{t("smtpError")}</span>
            )}
            {smtp.configured ? (
              <span className="numeric text-muted-foreground">
                {smtp.latencyMs} ms
              </span>
            ) : null}
            {smtp.configured && !smtp.reachable && smtp.errorMessage ? (
              <span
                dir="ltr"
                className="max-w-[420px] break-words text-[10px] text-muted-foreground"
                title={smtp.errorMessage}
              >
                {smtp.errorMessage}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
