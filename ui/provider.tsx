import { useQuery } from "@tanstack/react-query";
import { type Issue, get, n, age, date, link } from "./data";
import { Panel, Table, Empty } from "./shared";
type Pattern = {
  Type: string;
  Metric: string;
  Period: number;
  Streams: number;
  Drops: number;
  Recoveries: number;
  Typical: number;
};
export type Day = {
  Day: number;
  Checks: number;
  Good: number;
  Bad: number;
  Worst: number;
};
type History = {
  Days: Day[];
  Patterns: Pattern[];
  Hours: number[];
  Incidents: Issue[];
};
// A stream that keeps failing and soon recovers is usually late by design.
const likelyLate = (p: Pattern) =>
  p.Typical > 0 && p.Typical <= 4 * 3600 && p.Drops >= 3 * p.Streams;

export function Daily({ days }: { days: Day[] }) {
  return days.length < 2 ? (
    <Empty>Collecting history · Daily availability needs two days.</Empty>
  ) : (
    <>
      <div className="trend">
        {days.map((d) => {
          const share = (100 * d.Good) / Math.max(1, d.Good + d.Bad);
          const day = new Date(d.Day * 1000).toISOString().slice(0, 10);
          return (
            <span
              key={d.Day}
              title={`${day} · ${share.toFixed(1)}% healthy · worst check ${n(d.Worst)} affected · ${d.Checks} checks`}
              style={{ height: Math.max(3, share) + "%" }}
            />
          );
        })}
      </div>
      <footer>Share of rated streams that were healthy, per UTC day</footer>
    </>
  );
}

export function ProviderHistory({
  origin,
  range,
}: {
  origin: string;
  range: string;
}) {
  const { data, isError } = useQuery({
    queryKey: ["provider", origin, range],
    queryFn: () =>
      get<History>(
        `/api/provider?days=${range}&origin=${encodeURIComponent(origin)}`,
      ),
  });
  if (!data)
    return (
      <Panel title="Reporting behavior">
        <Empty>{isError ? "History unavailable" : "Loading…"}</Empty>
      </Panel>
    );
  const peak = Math.max(...data.Hours),
    total = data.Hours.reduce((a, b) => a + b, 0),
    hour = data.Hours.indexOf(peak);
  return (
    <>
      <Panel title="Daily availability">
        <Daily days={data.Days} />
      </Panel>
      <Panel title="Reporting behavior">
        {data.Patterns.length ? (
          <>
            <article>
              {n(total)} drops observed in the selected range.
              {data.Days.length >= 3 && total >= 20 && peak * 4 >= total && (
                <>
                  {" "}
                  {Math.round((100 * peak) / total)}% began between {hour}:00
                  and {hour}:59 UTC, which suggests a scheduled cause.
                </>
              )}
            </article>
            <Table
              pager="pattern"
              size={10}
              cols={[
                "Measurement",
                "Type",
                "Streams",
                "Drops",
                "Recoveries",
                "Typical recovery",
                "Reading",
              ]}
              rows={data.Patterns}
              render={(p) => (
                <>
                  <td>
                    <a
                      className="strong"
                      href={link("Measurements", {
                        origin,
                        type: p.Type,
                        metric: p.Metric,
                      })}
                    >
                      {p.Metric} · {p.Period}s
                    </a>
                  </td>
                  <td>{p.Type}</td>
                  <td>{n(p.Streams)}</td>
                  <td>{n(p.Drops)}</td>
                  <td>{n(p.Recoveries)}</td>
                  <td>{p.Typical ? age(p.Typical) : "—"}</td>
                  <td>
                    {likelyLate(p)
                      ? "Repeatedly late. The window may be too short"
                      : p.Recoveries
                        ? "Recovers"
                        : "No recovery seen"}
                  </td>
                </>
              )}
            />
          </>
        ) : (
          <Empty>No status changes recorded in this range.</Empty>
        )}
      </Panel>
      {!!data.Incidents.length && (
        <Panel title="Incident history">
          <Table
            pager="past"
            size={8}
            cols={["Incident", "Likely cause", "Detected", "Duration", "Peak"]}
            rows={data.Incidents}
            render={(i) => (
              <>
                <td>
                  <a className="strong" href={link("Incidents", { id: i.ID })}>
                    {i.Title}
                  </a>
                </td>
                <td>{i.Cause}</td>
                <td>{date(i.First)}</td>
                <td>{i.Closed ? age(i.Closed - i.First) : "Open"}</td>
                <td>{n(i.Peak || i.Count)}</td>
              </>
            )}
          />
        </Panel>
      )}
    </>
  );
}

type Transition = {
  At: number;
  Seen: number;
  Metric: string;
  Period: number;
  Was: string;
  Status: string;
};
export function StationHistory({
  type,
  origin,
  code,
}: {
  type: string;
  origin: string;
  code: string;
}) {
  const { data, isError } = useQuery({
    queryKey: ["station", type, origin, code],
    queryFn: () =>
      get<Transition[]>(
        "/api/station?" + new URLSearchParams({ type, origin, code }),
      ),
  });
  return (
    <>
      <h3>Status changes · last 30 days</h3>
      {isError ? (
        <p>History unavailable</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : data.length ? (
        data.slice(0, 40).map((t) => (
          <p key={t.At + t.Metric + t.Period}>
            {date(t.At)} · {t.Metric} · {t.Period}s · {t.Was || "New"} →{" "}
            {t.Status}
          </p>
        ))
      ) : (
        <p>No change since Pulse began recording this station.</p>
      )}
    </>
  );
}
