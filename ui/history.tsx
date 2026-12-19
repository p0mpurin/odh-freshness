import { useQuery } from "@tanstack/react-query";
import { type View, link, n, date, bad, get, published } from "./data";
import { Table, Panel, Empty } from "./shared";
import { Compare } from "./compare";
import { Daily, type Day } from "./provider";
type Change = { At: number; Subject: string };
export function HistoryView(v: View) {
  const { d, h } = v;
  const changes = useQuery({
    queryKey: ["changes", d.At],
    queryFn: () => get<Change[]>("/api/changes"),
  });
  const trend = useQuery({
    queryKey: ["trend", d.At],
    queryFn: () => get<Day[]>("/api/trend"),
  });

  const events = new Map<
    string,
    { origin: string; day: string; count: number; absent: number }
  >();
  for (const r of d.Rows) {
    if (
      !r.Seen ||
      d.At - r.Seen < 86400 ||
      !r.Streams?.every((m) => bad(m.Status))
    )
      continue;
    const day = new Date(r.Seen * 1000).toISOString().slice(0, 10);
    const k = JSON.stringify([day, r.Origin]);
    const a = events.get(k) || { origin: r.Origin, day, count: 0, absent: 0 };
    a.count++;
    if (r.Feed === "Absent") a.absent++;
    events.set(k, a);
  }
  const eventsList = [...events.values()]
    .filter((a) => a.count >= 25)
    .sort((a, b) => b.count - a.count);
  return (
    <>
      {!published && <Compare {...v} />}
      <Panel title="Long-term availability">
        <Daily days={trend.data || []} />
      </Panel>
      <Panel title="API contract changes">
        {changes.data?.length ? (
          <Table
            pager="contract"
            size={10}
            cols={["Change", "Detected"]}
            rows={changes.data}
            render={(c) => (
              <>
                <td style={{ whiteSpace: "normal" }}>{c.Subject}</td>
                <td>{date(c.At)}</td>
              </>
            )}
          />
        ) : (
          <Empty>
            {changes.isError
              ? "Change history unavailable"
              : "No recorded differences. Contracts are compared daily after the first baseline."}
          </Empty>
        )}
      </Panel>
      <Panel title="Monitoring checks">
        <Table
          rows={h}
          cols={[
            "Snapshot",
            "Stations",
            "Healthy",
            "Affected",
            "Open incidents",
            ...(published ? [] : ["Map"]),
          ]}
          render={(s) => (
            <>
              <td>
                {published ? (
                  date(s.At)
                ) : (
                  <a href={link("Overview", { at: String(s.At) })}>
                    {date(s.At)}
                  </a>
                )}
              </td>
              <td>{n(s.Stations)}</td>
              <td>{n(s.Good)}</td>
              <td>{n(s.Bad)}</td>
              <td>{s.Active}</td>
              {!published && (
                <td>
                  <a
                    href={link("Map", { at: String(s.At), status: "Affected" })}
                  >
                    Outages ↗
                  </a>
                </td>
              )}
            </>
          )}
        />
      </Panel>
      <Panel title="Same-day stops">
        <article>
          At least 25 stations per provider whose last values fall on one UTC
          date, with every stream affected and no update in 24 hours. Dates
          describe the current snapshot.
        </article>
        <Table
          rows={eventsList}
          cols={[
            "Last observation",
            "Provider",
            "Stations",
            "Absent from feed",
          ]}
          render={(e) => (
            <>
              <td>
                <a
                  href={link("Stations", {
                    origin: e.origin,
                    date: e.day,
                    status: "Affected",
                  })}
                >
                  {e.day}
                </a>
              </td>
              <td>{e.origin}</td>
              <td>{n(e.count)}</td>
              <td>
                {d.Feeds?.some((x) => x.Origin === e.origin && !x.Problem)
                  ? e.absent
                  : "Unchecked"}
              </td>
            </>
          )}
        />
      </Panel>
    </>
  );
}
