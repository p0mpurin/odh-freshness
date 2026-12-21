import { Source } from "./health";
import { published } from "./data";
import { Component, lazy, Suspense, type ReactNode } from "react";
// Each release renames the map file, so a tab opened before a release asks
// for a file that is gone. Reload once to fetch the current release.
const reloaded = "pulse-map-reload";
const StationMap = lazy(() =>
  import("./map").then(
    (m) => {
      sessionStorage.removeItem(reloaded);
      return m;
    },
    (e) => {
      if (sessionStorage.getItem(reloaded)) throw e;
      sessionStorage.setItem(reloaded, "1");
      location.reload();
      return new Promise<never>(() => {});
    },
  ),
);
class MapFrame extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="map-failed">
        The map could not load.{" "}
        <button onClick={() => location.reload()}>Reload the page</button>
      </p>
    ) : (
      this.props.children
    );
  }
}
import { useMemo } from "react";
import {
  type Station,
  type View,
  type Stream,
  match,
  key,
  change,
  link,
  bad,
  n,
  date,
  age,
  download,
} from "./data";
import { Filter, Table, SearchBox, Dialog, Label, Panel } from "./shared";
import { Trend } from "./overview";
import { StationValues } from "./live";
import { Download, ArrowRight } from "lucide-react";
import { ProviderHistory, StationHistory } from "./provider";
const matches = (status: string, filter: string) =>
  !filter ||
  status === filter ||
  (filter === "Affected" && (bad(status) || status === "Partial"));
export function Explore(v: View) {
  const { d, q, h } = v;
  const provider = q.view === "Providers",
    detail = provider && q.origin,
    group = (provider && !detail) || q.view === "Datasets",
    streams = q.view === "Measurements";
  const metrics = useMemo(
    () =>
      Array.from(
        new Set(d.Rows.flatMap((r) => r.Streams?.map((m) => m.Metric) || [])),
      ).sort(),
    [d],
  );
  const rows = useMemo(
    () =>
      d.Rows.filter(
        (r) =>
          (!q.date ||
            (r.Seen &&
              new Date(r.Seen * 1000).toISOString().slice(0, 10) === q.date &&
              r.Streams?.every((m) => bad(m.Status)))) &&
          (q.view !== "Data Quality" || r.Flags?.length) &&
          (!q.origin || r.Origin === q.origin) &&
          (!q.type || q.type === r.Type) &&
          (!q.incident || r.Streams?.some((m) => m.Incident === q.incident)) &&
          (!q.feed || r.Feed === q.feed) &&
          (!q.metric || r.Streams?.some((m) => m.Metric === q.metric)) &&
          (streams || matches(r.Status, q.status)) &&
          match(q.q, r.Name, r.Origin, r.Type, r.Code),
      ),
    [
      d,
      q.view,
      q.date,
      q.origin,
      q.type,
      q.feed,
      q.metric,
      q.status,
      q.incident,
      q.q,
      streams,
    ],
  );
  const measures = useMemo(
    () =>
      streams
        ? rows.flatMap(
            (r) =>
              r.Streams?.filter(
                (m) =>
                  matches(m.Status, q.status) &&
                  (!q.incident ||
                    (m.Incident === q.incident && bad(m.Status))) &&
                  (!q.metric || m.Metric === q.metric),
              ).map((m) => ({ r, m })) || [],
          )
        : [],
    [rows, streams, q.metric, q.status, q.incident],
  );
  const selected = q.id && d.Rows.find((r) => key(r) === q.id);
  if (group && !provider && !q.types) {
    const items = d.Catalog?.Items || [];
    const totals: Record<string, [number, number, number]> =
      Object.create(null);
    for (const r of d.Rows)
      for (const k of [r.Type, r.Type + "\0" + r.Origin]) {
        const t = (totals[k] ??= [0, 0, 0]);
        t[0]++;
        for (const m of r.Streams || []) {
          if (bad(m.Status)) t[2]++;
          else if (["Healthy", "Recovered"].includes(m.Status)) t[1]++;
        }
      }
    return (
      <>
        <div className="tools">
          <SearchBox />
          <a className="btn" href={link("Datasets", { types: "1" })}>
            Browse station types
          </a>
        </div>
        <Panel title="Open Data Hub catalog">
          <article>
            {d.Catalog?.Warning ||
              "Freshness covers active stations on matched Time Series routes. Unmapped datasets have no rating."}
          </article>
          <Table
            cols={[
              "Dataset",
              "Station type",
              "Stations",
              "Healthy",
              "Affected",
              "Catalog",
            ]}
            rows={items
              .filter((i) =>
                match(q.q, i.Shortname, i.ID, i.StationType, i.Origin),
              )
              .sort(
                (a, b) => Number(!!b.StationType) - Number(!!a.StationType),
              )}
            render={(i) => {
              const stats =
                totals[i.StationType + (i.Origin ? "\0" + i.Origin : "")];
              return (
                <>
                  <td>
                    <a
                      className="strong"
                      href={
                        "https://tourism.api.opendatahub.com/v1/MetaData/" +
                        encodeURIComponent(i.ID)
                      }
                    >
                      {i.Shortname || i.ID} ↗
                    </a>
                  </td>
                  <td>
                    {stats ? (
                      <a
                        href={link("Stations", {
                          origin: i.Origin,
                          type: i.StationType,
                        })}
                      >
                        {i.StationType} {i.Origin}
                      </a>
                    ) : (
                      "Unrated"
                    )}
                  </td>
                  {[0, 1, 2].map((j) => (
                    <td key={j}>{stats ? n(stats[j]) : "—"}</td>
                  ))}
                  <td>{i.Deprecated ? "Deprecated" : "Listed"}</td>
                </>
              );
            }}
          />
        </Panel>
      </>
    );
  }
  if (group) {
    const totals: Record<string, number[]> = Object.create(null);
    for (const r of d.Rows) {
      const name = provider ? r.Origin : r.Type;
      const a = (totals[name] ??= [0, 0, 0, 0]);
      a[0]++;
      for (const m of r.Streams || []) {
        a[
          bad(m.Status)
            ? 2
            : m.Status === "Healthy" || m.Status === "Recovered"
              ? 1
              : 3
        ]++;
      }
    }
    return (
      <>
        <div className="tools">
          <SearchBox />
          {!provider && (
            <small>Coverage grouped by Time Series station type</small>
          )}
        </div>
        <section>
          <Table
            cols={[
              provider ? "Provider" : "Station type",
              "Stations",
              "Healthy",
              "Affected",
              "Unrated",
            ]}
            rows={Object.entries(totals)
              .filter(([k]) => match(q.q, k))
              .sort((a, b) => b[1][2] - a[1][2])}
            render={([name, a]) => (
              <>
                <td>
                  <a
                    className="strong"
                    href={
                      provider
                        ? link("Providers", { origin: name })
                        : link("Stations", { type: name })
                    }
                  >
                    {name}
                  </a>
                </td>
                {a.map((x, i) => (
                  <td key={i}>{n(x)}</td>
                ))}
              </>
            )}
          />
        </section>
      </>
    );
  }
  const stationLink = (r: Station) => (
    <a className="strong" href={link(q.view, { ...q, id: key(r) })}>
      {r.Name || r.Code}
    </a>
  );
  const seen = (t: number) =>
    t ? <span title={date(t)}>{age(d.At - t)}</span> : "—";
  return (
    <>
      {detail && <Source {...v} />}
      {detail && (
        <Panel
          title={detail}
          action={
            <a href={link("Incidents", { q: detail })}>
              Incident history <ArrowRight />
            </a>
          }
        >
          <article>
            {n(d.Providers[detail]?.[0] || 0)} stations ·{" "}
            {n(d.Providers[detail]?.[1] || 0)} healthy streams ·{" "}
            {n(d.Providers[detail]?.[2] || 0)} affected
            <p>
              {d.Feeds?.some((f) => f.Origin === detail)
                ? "Source membership adapter configured"
                : "Source membership unchecked"}{" "}
              ·{" "}
              <a href="https://docs.opendatahub.com/use-data/time-series-api/reference/">
                Time Series documentation ↗
              </a>
            </p>
            <div className="tools">
              {[
                ...new Set(
                  d.Rows.filter((r) => r.Origin === detail).map((r) => r.Type),
                ),
              ].map((type) => (
                <a
                  className="btn"
                  key={type}
                  href={link("Stations", { origin: detail, type })}
                >
                  {type}
                </a>
              ))}
            </div>
            <small>Healthy streams per monitored check</small>
          </article>
          <Trend
            history={h.filter((s) => s.Providers[detail])}
            value={(s) => s.Providers[detail][1]}
          />
        </Panel>
      )}
      {!published && detail && (
        <ProviderHistory
          origin={detail}
          range={q.range || localStorage.range || "7"}
        />
      )}
      {q.incident && (
        <p>
          Streams in{" "}
          <a href={link("Incidents", { id: q.incident })}>
            {d.Incidents?.find((i) => i.ID === q.incident)?.Title ||
              "a closed incident"}
          </a>
        </p>
      )}
      {!q.date && q.view === "Data Quality" && (
        <p>
          Flags are observations for review. A flagged value can still be valid.
        </p>
      )}
      {q.date && <p>Last measurement on {q.date} UTC</p>}
      <div className="tools">
        <SearchBox placeholder="Find station or code" />
        {!detail && (
          <Filter
            name="origin"
            title="All providers"
            options={Object.keys(d.Providers).sort()}
          />
        )}
        <Filter
          name="type"
          title="All types"
          options={Object.keys(d.Types).sort()}
        />
        <Filter name="metric" title="All measurements" options={metrics} />
        <Filter
          name="status"
          title="All statuses"
          options={[
            "Affected",
            ...Object.keys(d.ByStatus),
            ...(streams ? [] : ["Partial", "Unknown"]),
          ]}
        />
        {q.view !== "Map" && (
          <a
            className="btn"
            href={link("Map", { ...q, view: "Map", page: "" })}
          >
            Map
          </a>
        )}
        <Filter name="feed" title="All feeds" options={["Listed", "Absent"]} />
        <a className="btn" href={link(q.view)}>
          Reset
        </a>
        <button
          aria-label="Export filtered records"
          onClick={() => download("results.json", streams ? measures : rows)}
        >
          <Download />
        </button>
      </div>
      {q.view === "Map" && (
        <MapFrame>
          <Suspense fallback="Loading map…">
            <StationMap rows={rows} />
          </Suspense>
        </MapFrame>
      )}
      <section>
        {q.view === "Data Quality" ? (
          <Table
            cols={["Station", "Provider", "Suspected anomalies"]}
            rows={rows}
            render={(r) => (
              <>
                <td>{stationLink(r)}</td>
                <td>{r.Origin}</td>
                <td style={{ whiteSpace: "normal" }}>{r.Flags?.join(" • ")}</td>
              </>
            )}
          />
        ) : streams ? (
          <Table
            cols={[
              "Measurement",
              "Station",
              "Status",
              "Period",
              "Window",
              "Age",
            ]}
            rows={measures}
            render={({ m, r }) => (
              <>
                <td title={m.Reason}>{m.Metric}</td>
                <td>{stationLink(r)}</td>
                <td>
                  <Label s={m.Status} />
                </td>
                <td>{m.Period}s</td>
                <td>{age(m.Expected)}</td>
                <td>{seen(m.Seen)}</td>
              </>
            )}
          />
        ) : (
          <Table
            cols={[
              "Station",
              "Provider",
              "Type",
              "Status",
              "Streams",
              "Latest",
            ]}
            rows={rows}
            render={(r) => (
              <>
                <td>{stationLink(r)}</td>
                <td>
                  <a href={link("Providers", { origin: r.Origin })}>
                    {r.Origin}
                  </a>
                </td>
                <td>{r.Type}</td>
                <td>
                  <Label s={r.Status} />
                </td>
                <td>{r.Streams?.length || 0}</td>
                <td>{seen(r.Seen)}</td>
              </>
            )}
          />
        )}
      </section>
      {selected && <StationSheet s={selected} now={d.At} />}
    </>
  );
}

export function StationSheet({ s, now }: { s: Station; now: number }) {
  const report = (m: Stream) => (
    <div key={m.Metric + m.Period} className="line">
      <b>
        {m.Metric} · {m.Period}s {m.Unit}
      </b>
      <Label s={m.Status} />
      <p>
        {m.Reason} · Window {age(m.Expected)} · Last {date(m.Seen)}
        {m.Cadence ? " · Observed " + age(m.Cadence) : ""}
        {m.Since && m.Since < now ? " · Since " + date(m.Since) : ""}
        {m.Incident && bad(m.Status) && (
          <>
            {" · "}
            <a href={link("Incidents", { id: m.Incident })}>Incident</a>
          </>
        )}
      </p>
    </div>
  );
  return (
    <Dialog title={s.Name || s.Code} close={() => change({ id: "" })}>
      <p>
        {s.Type} · {s.Code}
      </p>
      <a className="btn" href={link("Providers", { origin: s.Origin })}>
        {s.Origin} <ArrowRight />
      </a>
      {s.Feed && <p>Upstream membership · {s.Feed}</p>}
      {s.Flags?.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {published ? (
        s.Streams?.map(report)
      ) : (
        <>
          <StationValues key={key(s)} s={s} report={report} />
          <StationHistory type={s.Type} origin={s.Origin} code={s.Code} />
        </>
      )}
    </Dialog>
  );
}
