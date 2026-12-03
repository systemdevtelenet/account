"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, BarChart3, UserRoundX } from "lucide-react";
import type { DashboardAttritionBreakdown, SeparationAnalysisSummary } from "../../lib/supabase/workforce-data";

const COLORS = ["var(--color-chart-1)", "var(--color-chart-2)", "var(--color-chart-3)", "var(--color-chart-4)", "var(--color-chart-5)", "var(--color-chart-6)"];
const panel = "dashboard-analytics-panel min-w-0 rounded-xl border p-4 sm:p-5";

/** Renders the shared separation KPI cards, quarterly exit summary, and reason breakdown charts. */
export default function AttritionSummary({
  data,
  loading,
  showDriverCards = false,
}: {
  data: (SeparationAnalysisSummary & Partial<DashboardAttritionBreakdown>) | null;
  loading: boolean;
  showDriverCards?: boolean;
}) {
  const reasons = data?.annualSeparationReasons ?? [];
  const total = reasons.reduce((sum, reason) => sum + reason.count, 0);
  const ranked = reasons.map((reason, index) => ({
    ...reason,
    share: total ? reason.count / total * 100 : 0,
    color: COLORS[index % COLORS.length],
  }));
  const quarterNames = ["Q1 (Jan - Mar)", "Q2 (Apr - Jun)", "Q3 (Jul - Sep)", "Q4 (Oct - Dec)"];
  const primaryDriver = ranked[0];
  const secondaryDriver = ranked[1];
  const exitScopeCounts = data?.annualExitScopeCounts;
  const companyExitsByAccount = data?.annualCompanyExitsByAccount;
  const movementReasons = data?.annualAccountMovementReasons;
  const movementTotal = data?.annualAccountMovementCount ?? movementReasons?.reduce((sum, reason) => sum + reason.count, 0) ?? 0;
  const rankedMovements = (movementReasons ?? []).map((reason, index) => ({
    ...reason,
    color: COLORS[(index + 1) % COLORS.length],
  }));
  const exitScopeChartData = exitScopeCounts ? [
    { scope: "Company", exits: exitScopeCounts.company },
    { scope: "Account", exits: exitScopeCounts.account },
    { scope: "LOB", exits: exitScopeCounts.lob },
    { scope: "Internal", exits: exitScopeCounts.internal },
    { scope: "Unclassified", exits: exitScopeCounts.unclassified },
  ] : [];

  return (
    <div className="mt-4 grid gap-4">
      {showDriverCards && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <article className="dashboard-analytics-panel relative min-w-0 overflow-hidden rounded-xl border p-4 sm:p-5" style={{ backgroundColor: "var(--color-dashboard-hero)", borderColor: "color-mix(in srgb, var(--color-dashboard-hero-ink) 22%, transparent)" }}>
            <UserRoundX aria-hidden="true" className="pointer-events-none absolute right-[-8px] top-1/2 -translate-y-1/2" size={66} strokeWidth={1.5} style={{ color: "var(--color-dashboard-hero-ink)", opacity: 0.18 }} />
            <div className="relative z-10 max-w-[calc(100%-2.5rem)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--color-hero-soft-ink)" }}>Total period exits</p>
              <p className="mt-2 text-4xl font-bold leading-none tracking-tight tabular-nums" style={{ color: "var(--color-dashboard-hero-ink)" }}>
                {data ? total.toLocaleString() : loading ? "—" : "Unavailable"}
              </p>
            </div>
          </article>
          <article className="dashboard-analytics-panel relative min-w-0 overflow-hidden rounded-xl border p-4 sm:p-5" style={{ backgroundColor: "var(--color-dashboard-hero)", borderColor: "color-mix(in srgb, var(--color-dashboard-hero-ink) 22%, transparent)" }}>
            <BarChart3 aria-hidden="true" className="pointer-events-none absolute right-[-8px] top-1/2 -translate-y-1/2" size={66} strokeWidth={1.5} style={{ color: "var(--color-dashboard-hero-ink)", opacity: 0.18 }} />
            <div className="relative z-10 max-w-[calc(100%-2.5rem)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--color-hero-soft-ink)" }}>Primary separation driver (#1)</p>
              <p className="mt-2 truncate text-[22px] font-bold leading-tight tracking-tight" style={{ color: "var(--color-dashboard-hero-ink)" }}>
                {primaryDriver ? `#1 ${primaryDriver.label.toUpperCase()}` : loading ? "Loading…" : "No recorded driver"}
              </p>
              <p className="mt-1 text-xs" style={{ color: "var(--color-hero-soft-ink)" }}>
                {primaryDriver ? `${primaryDriver.count.toLocaleString()} Exits (${primaryDriver.share.toFixed(2)}%)` : "—"}
              </p>
            </div>
          </article>
          <article className="dashboard-analytics-panel relative min-w-0 overflow-hidden rounded-xl border p-4 sm:p-5" style={{ backgroundColor: "var(--color-dashboard-hero)", borderColor: "color-mix(in srgb, var(--color-dashboard-hero-ink) 22%, transparent)" }}>
            <Activity aria-hidden="true" className="pointer-events-none absolute right-[-8px] top-1/2 -translate-y-1/2" size={66} strokeWidth={1.5} style={{ color: "var(--color-dashboard-hero-ink)", opacity: 0.18 }} />
            <div className="relative z-10 max-w-[calc(100%-2.5rem)]">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--color-hero-soft-ink)" }}>Secondary driver (#2)</p>
              <p className="mt-2 truncate text-[22px] font-bold leading-tight tracking-tight" style={{ color: "var(--color-dashboard-hero-ink)" }}>
                {secondaryDriver ? `#2 ${secondaryDriver.label.toUpperCase()}` : loading ? "Loading…" : "No second driver"}
              </p>
              <p className="mt-1 text-xs" style={{ color: "var(--color-hero-soft-ink)" }}>
                {secondaryDriver ? `${secondaryDriver.count.toLocaleString()} Exits (${secondaryDriver.share.toFixed(2)}%)` : "—"}
              </p>
            </div>
          </article>
        </div>
      )}

      {exitScopeCounts && companyExitsByAccount && (
        <section className={panel} aria-labelledby="attrition-scope-heading">
          <div>
            <h3 id="attrition-scope-heading" className="text-sm font-bold">Company exits and workforce movements</h3>
            <p className="dashboard-analytics-muted mt-1 text-xs">
              Compare company exits with account, LOB, and internal movements. Each scope is counted separately.
            </p>
          </div>
          <div className="mt-5 grid gap-6 lg:grid-cols-2">
            <div>
              <h4 className="text-xs font-semibold">Event scope this year</h4>
              <div className="mt-3 h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={exitScopeChartData} layout="vertical" margin={{ top: 4, right: 18, bottom: 4, left: 8 }}>
                    <CartesianGrid horizontal={false} stroke="var(--color-rule)" strokeDasharray="3 3" />
                    <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                    <YAxis type="category" dataKey="scope" width={112} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                    <Tooltip cursor={{ fill: "var(--color-paper-2)" }} contentStyle={{ backgroundColor: "var(--color-paper)", border: "1px solid var(--color-rule)", borderRadius: 10, color: "var(--color-ink)" }} formatter={(value) => [Number(value).toLocaleString(), "Events"]} />
                    <Bar dataKey="exits" fill="var(--color-chart-primary)" radius={[0, 5, 5, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold">Company exits by last assigned account</h4>
              {companyExitsByAccount.length ? (
                <div className="mt-3 w-full" style={{ height: Math.max(180, companyExitsByAccount.length * 34) }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={companyExitsByAccount} layout="vertical" margin={{ top: 4, right: 18, bottom: 4, left: 8 }}>
                      <CartesianGrid horizontal={false} stroke="var(--color-rule)" strokeDasharray="3 3" />
                      <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                      <YAxis type="category" dataKey="accountName" width={132} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                      <Tooltip cursor={{ fill: "var(--color-paper-2)" }} contentStyle={{ backgroundColor: "var(--color-paper)", border: "1px solid var(--color-rule)", borderRadius: 10, color: "var(--color-ink)" }} formatter={(value) => [Number(value).toLocaleString(), "Company exits"]} />
                      <Bar dataKey="count" fill="var(--color-chart-1)" radius={[0, 5, 5, 0]} maxBarSize={24} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="dashboard-analytics-muted mt-3 text-xs">No company exits recorded this year.</p>
              )}
            </div>
          </div>
        </section>
      )}

      <section className={panel} aria-labelledby="quarterly-attrition-heading">
        <div className="mb-4">
          <h3 id="quarterly-attrition-heading" className="text-sm font-bold">Quarterly Exits &amp; Top Reason Summary</h3>
          <p className="dashboard-analytics-muted mt-1 text-xs">Recorded company exits and top separation reasons by quarter. The current quarter is shown to date.</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(data?.quarterlyExits ?? [1, 2, 3, 4].map((quarter) => ({ quarter, count: null, change: null, topReason: null }))).map((item) => (
            <article key={item.quarter} className="dashboard-quarter-card rounded-lg border p-4">
              <p className="dashboard-analytics-muted text-[11px]">{quarterNames[item.quarter - 1]}</p>
              <p className="mt-3 text-[28px] font-bold leading-none tabular-nums">{data ? item.count?.toLocaleString() ?? "Unavailable" : loading ? "—" : "Unavailable"}</p>
              <p className={`mt-1 text-[11px] ${item.change === null ? "dashboard-analytics-muted" : item.change > 0 ? "text-red-600" : "text-emerald-700"}`}>
                {item.change === null ? "— vs previous quarter" : `${item.change > 0 ? "↑" : item.change < 0 ? "↓" : "→"} ${Math.abs(item.change).toLocaleString()} exits vs previous quarter`}
              </p>
              <p className="dashboard-analytics-muted mt-3 text-[11px]">Top driver: <strong className="text-[var(--color-accent)]">{item.topReason ?? "No recorded exits"}</strong></p>
            </article>
          ))}
        </div>
      </section>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <section className={panel} aria-labelledby="separation-share-heading">
          <h3 id="separation-share-heading" className="text-sm font-bold">Company Exit Reasons This Year</h3>
          <p className="dashboard-analytics-muted mt-1 text-xs">Reasons for company-wide exits. Account and internal movements are shown separately below.</p>
          {ranked.length ? (
            <div className="mt-4 grid min-h-[250px] items-center gap-2 sm:grid-cols-[minmax(180px,1fr)_minmax(0,1.25fr)]">
              <div className="relative mx-auto h-[230px] w-full max-w-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={ranked} dataKey="count" nameKey="label" innerRadius="52%" outerRadius="83%" stroke="none">
                      {ranked.map((reason) => <Cell key={reason.label} fill={reason.color} />)}
                    </Pie>
                    <Tooltip formatter={(value, name) => [`${Number(value).toLocaleString()} (${total ? (Number(value) / total * 100).toFixed(2) : "0.00"}%)`, name]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <strong className="text-xl tabular-nums">{total.toLocaleString()}</strong>
                  <span className="dashboard-analytics-muted mt-1 text-[10px]">Total exits</span>
                </div>
              </div>
              <ul className="space-y-2">
                {ranked.map((reason) => (
                  <li key={reason.label} className="grid grid-cols-[minmax(0,1fr)_36px_48px] items-center gap-2 text-[11px]">
                    <span className="flex min-w-0 items-center gap-2"><i aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: reason.color }} /><span className="truncate dashboard-analytics-muted">{reason.label}</span></span>
                    <strong className="text-right tabular-nums">{reason.count.toLocaleString()}</strong>
                    <strong className="text-right text-[var(--color-accent)] tabular-nums">{reason.share.toFixed(2)}%</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="dashboard-analytics-muted grid min-h-[250px] place-items-center text-sm">{loading ? "Loading separation history…" : "No separation reasons recorded this year."}</p>}
        </section>

        <section className={panel} aria-labelledby="ranked-separation-heading">
          <h3 id="ranked-separation-heading" className="text-sm font-bold">Ranked Company Exit Reasons</h3>
          <p className="dashboard-analytics-muted mt-1 text-xs">Top reasons for company-wide exits this year.</p>
          {ranked.length ? <ol className="mt-4 space-y-3">
            {ranked.map((reason, index) => (
              <li key={reason.label} className="grid grid-cols-[30px_minmax(0,1fr)_36px] items-center gap-2 text-[11px]">
                <span className="grid h-6 place-items-center rounded-md bg-[var(--color-paper-2)] font-semibold" style={{ color: reason.color }}>#{index + 1}</span>
                <div className="min-w-0">
                  <div className="flex justify-between gap-2"><span className="truncate">{reason.label}</span><span className="dashboard-analytics-muted shrink-0 tabular-nums">{reason.share.toFixed(2)}%</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--color-paper-2)]"><div className="h-full rounded-full" style={{ width: `${reason.share}%`, backgroundColor: reason.color }} /></div>
                </div>
                <strong className="text-right tabular-nums">{reason.count.toLocaleString()}</strong>
              </li>
            ))}
          </ol> : <p className="dashboard-analytics-muted grid min-h-[250px] place-items-center text-sm">{loading ? "Loading separation history…" : "No separation categories recorded this year."}</p>}
        </section>
      </div>

      {movementReasons !== undefined && (
        <section className={panel} aria-labelledby="account-movement-reasons-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id="account-movement-reasons-heading" className="text-sm font-bold">Account, LOB &amp; Internal Movements</h3>
              <p className="dashboard-analytics-muted mt-1 text-xs">
                Reasons for account or LOB departures and internal changes. These events do not add to company attrition.
              </p>
            </div>
            <span className="rounded-full border border-[var(--color-rule)] bg-[var(--color-paper-2)] px-3 py-1 text-xs font-semibold tabular-nums">
              {data?.annualAccountMovementCount?.toLocaleString() ?? movementTotal.toLocaleString()} movements
            </span>
          </div>
          {rankedMovements.length ? (
            <div className="mt-4 h-[min(320px,60vh)] min-h-[190px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rankedMovements} layout="vertical" margin={{ top: 6, right: 28, bottom: 6, left: 8 }}>
                  <CartesianGrid horizontal={false} stroke="var(--color-rule)" strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                  <YAxis type="category" dataKey="label" width={150} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                  <Tooltip cursor={{ fill: "var(--color-paper-2)" }} contentStyle={{ backgroundColor: "var(--color-paper)", border: "1px solid var(--color-rule)", borderRadius: 10, color: "var(--color-ink)" }} formatter={(value) => [Number(value).toLocaleString(), "Movements"]} />
                  <Bar dataKey="count" radius={[0, 5, 5, 0]} maxBarSize={30}>
                    {rankedMovements.map((reason) => <Cell key={reason.label} fill={reason.color} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="dashboard-analytics-muted grid min-h-[190px] place-items-center text-sm">
              {loading ? "Loading account and internal movement history…" : "No account, LOB, or internal movements recorded this year."}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
