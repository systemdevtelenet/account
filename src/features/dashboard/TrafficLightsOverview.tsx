"use client";

import { Activity } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TrafficLightsOverview as TrafficLightsData } from "../../lib/traffic-lights-types";

const numberFormat = new Intl.NumberFormat("en-US");
const panelClass = "dashboard-analytics-panel h-full min-w-0 rounded-xl border p-4 sm:p-5";
const chartTooltip = {
  backgroundColor: "var(--color-paper)",
  border: "1px solid var(--color-rule)",
  borderRadius: 9,
  color: "var(--color-ink)",
};

/** Converts an ISO date to a short month and day label for the chart. */
function formatFriday(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" })
    .format(new Date(`${value}T00:00:00.000Z`));
}

/** Shows one simple weekly trend chart for every account in the caller's authorized scope. */
export default function TrafficLightsOverview({
  data,
  loading,
  error,
}: {
  data: TrafficLightsData | null;
  loading: boolean;
  error: string;
}) {
  const trend = (data?.weeklyTrend ?? []).map((point) => ({
    friday: point.friday,
    label: formatFriday(point.friday),
    okay: point.statusCounts.okay,
    shaky: point.statusCounts.shaky,
    exitStatuses: point.statusCounts.accountRemoved + point.statusCounts.terminated + point.statusCounts.resigned,
  }));

  return (
    <section className="min-w-0" aria-labelledby="traffic-lights-overview-title" aria-busy={loading}>
      <article className={panelClass}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="traffic-trend-icon" aria-hidden="true"><Activity size={19} /></span>
            <div>
              <h2 id="traffic-lights-overview-title" className="text-base font-bold">Weekly Traffic Lights trends</h2>
              <p className="dashboard-analytics-muted mt-1 text-xs">
                Saved status counts across all accounts in your access. Exit statuses combines Account Removed, Terminated, and Resigned.
              </p>
            </div>
          </div>
          {data && <span className="traffic-trend-date">Week ending {formatFriday(data.currentFriday)}</span>}
        </div>

        {error && !data ? (
          <p role="alert" className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-wash-soft)] px-4 py-3 text-sm text-[var(--color-danger-text)]">{error}</p>
        ) : loading && !data ? (
          <div className="traffic-trend-empty min-h-[320px] lg:min-h-[380px] 2xl:min-h-[430px]">Loading weekly status trends…</div>
        ) : !data?.accounts.length ? (
          <div className="traffic-trend-empty min-h-[320px] lg:min-h-[380px] 2xl:min-h-[430px]">No accounts are assigned to your access scope.</div>
        ) : (
          <div className="h-[320px] w-full lg:h-[380px] 2xl:h-[430px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 14, bottom: 4, left: -16 }}>
                <CartesianGrid stroke="var(--color-rule)" strokeDasharray="3 3" />
                <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                <Tooltip
                  contentStyle={chartTooltip}
                  formatter={(value, name) => [numberFormat.format(Number(value)), String(name)]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.friday ? `Friday, ${formatFriday(payload[0].payload.friday)}` : ""}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: "var(--color-muted)" }} />
                <Line type="monotone" dataKey="okay" name="Okay" stroke="var(--color-traffic-okay)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="shaky" name="Shaky" stroke="var(--color-traffic-shaky)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="exitStatuses" name="Exit statuses" stroke="var(--color-traffic-terminated)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </article>
    </section>
  );
}
