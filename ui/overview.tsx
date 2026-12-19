import { useMemo } from "react";
import {
  type View,
  type Summary,
  age,
  link,
  n,
  color,
  date,
  published,
} from "./data";
import { Empty, Panel } from "./shared";
import { Issues } from "./incidents";
import { daysLeft, nextDeadline, useProjects } from "./compatibility";
import { Assistant, More, useWorklist } from "./assistant";
import { Pinned, Poster, useLive } from "./live";
import { Due, reasons, todo } from "./issues";
import { Specimen, Spark, type Leaf } from "./tree";

export function Trend({
  history,
  value,
}: {
  history: Summary[];
  value: (s: Summary) => number;
}) {
  const series = (
    history.length <= 120
      ? history
      : Array.from(
          { length: 120 },
          (_, i) => history[Math.round((i * (history.length - 1)) / 119)],
        )
  ).toReversed();
  const high = Math.max(1, ...series.map(value));
  return series.length < 2 ? (
    <Empty>Collecting history · Trends appear after the second check.</Empty>
  ) : series.length < 6 ? (
    <article className="checks">
      {series.map((s) => (
        <a
          key={s.At}
          href={
            published
              ? link("Changelog")
              : link("Overview", { at: String(s.At) })
          }
        >
          <small>{date(s.At)}</small>
          <b>{n(value(s))}</b>
        </a>
      ))}
    </article>
  ) : (
    <>
      <div className="trend">
        {series.map((s) => (
          <a
            href={
              published
                ? link("Changelog")
                : link("Overview", { at: String(s.At) })
            }
            key={s.At}
            aria-label={date(s.At) + " · " + n(value(s))}
            title={date(s.At) + " · " + n(value(s))}
            style={{ height: Math.max(3, (100 * value(s)) / high) + "%" }}
          />
        ))}
      </div>
      <footer>
        {date(series[0].At)} · {n(value(series[0]))} → {date(series.at(-1)!.At)}{" "}
        · {n(value(series.at(-1)!))}
      </footer>
    </>
  );
}

// Statuses from good to bad, so the red end of the band is the problem.
const order = [
  "Healthy",
  "Recovered",
  "Not applicable",
  "Insufficient history",
  "Delayed",
  "Anomaly",
  "Missing",
  "Stale",
  "Silent",
];

function Band({ d }: { d: View["d"] }) {
  const parts = Object.entries(d.ByStatus)
    .filter(([, v]) => v)
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  return (
    <>
      <div className="band" aria-hidden="true">
        {parts.map(([s, v]) => (
          <a
            key={s}
            tabIndex={-1}
            title={s + " · " + n(v)}
            href={link("Measurements", { status: s })}
            style={{ flexGrow: v, background: color[s] || "var(--mute)" }}
          />
        ))}
      </div>
      <div className="legend">
        {parts.map(([s, v]) => (
          <a key={s} href={link("Measurements", { status: s })}>
            <i style={{ background: color[s] || "var(--mute)" }} />
            <b>{n(v)}</b> {s}
          </a>
        ))}
      </div>
    </>
  );
}

const day = 86400;
const share = (s: Summary) => (s.Streams ? (100 * s.Good) / s.Streams : 0);

// The dot map covers Switzerland and South Tyrol, where nearly all stations are.
const [west, east, south, north] = [5.9, 12.55, 45.75, 47.85];
const step = 9,
  wide = 760,
  scale = wide / (east - west),
  tall = Math.round(
    ((north - south) * scale) / Math.cos((46.8 * Math.PI) / 180),
  );
const spot = (lat: number, lon: number) => [
  (lon - west) * scale,
  ((north - lat) / (north - south)) * tall,
];
const towns: [string, number, number][] = [
  ["Bolzano", 46.498, 11.354],
  ["Zürich", 47.377, 8.541],
  ["Geneva", 46.204, 6.143],
];
const late = ["Stale", "Silent", "Delayed", "Partial", "Anomaly", "Missing"];

function Dots({ rows }: { rows: View["d"]["Rows"] }) {
  const { paths, total } = useMemo(() => {
    const cells = new Map<string, [number, number, number]>();
    let total = 0;
    for (const r of rows) {
      const [x, y] = spot(r.Lat, r.Lon);
      if (x < 0 || y < 0 || x >= wide || y >= tall) continue;
      total++;
      const k = Math.floor(x / step) + "," + Math.floor(y / step);
      const c = cells.get(k) || [0, 0, 0];
      c[0]++;
      if (late.includes(r.Status)) c[2]++;
      else if (r.Status === "Healthy" || r.Status === "Recovered") c[1]++;
      cells.set(k, c);
    }
    const paths = { mute: "", ink: "", red: "" };
    for (const [k, [all, good, bad]] of cells) {
      const [x, y] = k.split(",").map((v) => (Number(v) + 0.5) * step);
      const r = Math.min(step / 2 - 0.3, 1.2 + Math.log2(all) * 0.55);
      paths[!good && !bad ? "mute" : bad > good ? "red" : "ink"] +=
        `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
    }
    return { paths, total };
  }, [rows]);
  if (!total) return null;
  return (
    <a className="dots" href={link("Map")}>
      <svg
        viewBox={`0 0 ${wide} ${tall}`}
        role="img"
        aria-label={`Map of ${n(total)} stations in and around Switzerland and South Tyrol`}
      >
        {Object.entries(paths).map(([name, path]) => (
          <path key={name} d={path} fill={`var(--${name})`} />
        ))}
        {towns.map(([name, lat, lon]) => {
          const [x, y] = spot(lat, lon);
          return (
            <text key={name} x={x + 8} y={y + 5}>
              {name}
            </text>
          );
        })}
      </svg>
      <small>
        {n(total)} stations in and around Switzerland and South Tyrol. Orange:
        most nearby stations are late or stopped. Grey: no recent verdict.
      </small>
    </a>
  );
}

export function Overview({ d, h, own }: View & { own: boolean }) {
  const incidents = d.Incidents || [],
    open = incidents.filter((i) => !i.Closed),
    providers = Object.entries(d.Providers)
      .filter((r) => r[1][2])
      .sort((a, b) => b[1][2] - a[1][2]);
  const { data: projects } = useProjects();
  const deadline = nextDeadline(projects || []);
  const { data: list } = useWorklist(own);
  const { data: live } = useLive(!link("").includes("at="));
  const next = list ? todo(list.Issues) : [];
  // A young database has no check from a day ago. Its first check found every
  // existing problem at once, so only later ones count as new.
  const full = h.find((s) => s.At <= d.At - day + 3600);
  const before = full || h.at(-1)!;
  const change = d.Good - before.Good;
  const recent = [
    {
      name: "New incidents",
      value: n(incidents.filter((i) => i.First > before.At).length),
      to: link("Incidents", { status: "Open" }),
    },
    {
      name: "Incidents closed",
      value: n(incidents.filter((i) => i.Closed > before.At).length),
      to: link("Incidents", { status: "Recovered" }),
    },
    {
      name: "Change in healthy measurements",
      value: (change > 0 ? "+" : change < 0 ? "−" : "") + n(Math.abs(change)),
      to: link("Changelog"),
    },
    {
      name: "APIs answering",
      value: `${d.Probes?.filter((x) => !x.Problem).length || 0} of ${d.Probes?.length || 0}`,
      to: link("API Health"),
    },
  ];
  // Trees show the share of rated measurements that is late or has stopped.
  const leaves = Object.entries(d.Providers).map(
    ([name, [stations, good, bad]]): Leaf => {
      const share = good + bad ? bad / (good + bad) : -1;
      return {
        id: name,
        name,
        size: stations,
        troubled: share > 0.1,
        count: bad,
        tone:
          share < 0
            ? "none"
            : share > 0.5
              ? "urgent"
              : share > 0.1
                ? "later"
                : "ok",
        note:
          share < 0
            ? `${n(stations)} stations, not rated yet`
            : `${n(stations)} stations, ${Math.round(100 * share)}% late or stopped`,
        href: link("Providers", { origin: name }),
      };
    },
  );
  const worst = providers.slice(0, 10).map(([name]) => name);
  return (
    <>
      <Specimen
        leaves={leaves}
        named={worst}
        heads={["Provider", "Late"]}
        title={
          <h1>
            <em>{share(d).toFixed(1)}%</em> of Open Data Hub measurements arrive
            on time
          </h1>
        }
        inset={
          h.length > 5 && (
            <Spark
              title="On time"
              note={`${share(h.at(-1)!).toFixed(1)}% to ${share(h[0]).toFixed(1)}% since ${date(h.at(-1)!.At)}`}
              values={h.map(share).toReversed()}
            />
          )
        }
        facts={[
          `${n(d.Stations)} stations checked`,
          `${n(d.Streams)} measurements`,
          `${n(d.Bad)} late or stopped`,
        ]}
        legend={[
          ["urgent", "Mostly late or stopped"],
          ["later", "Partly late"],
          ["ok", "On time"],
          ["none", "Not rated yet"],
        ]}
      >
        <p>
          Pulse checks every station of Open Data Hub South Tyrol once an hour.
          Each clump of leaves is one data provider. The providers named here
          have the most measurements that are late or have stopped.
        </p>
      </Specimen>
      <Band d={d} />
      {!published && <Pinned />}
      {live && <Poster d={live} more />}
      <div className="hero">
        {deadline && (
          <a
            className="due"
            href={link("Compatibility", { when: deadline.when })}
          >
            <strong>{daysLeft(deadline.when)}</strong>
            <p>
              days until {deadline.repos} components can lose fields they still
              read. Removal is announced after {deadline.when}.
            </p>
          </a>
        )}
        <Dots rows={d.Rows} />
      </div>
      {list && (
        <div className="work">
          <Panel
            title={published ? "Issues to review" : "Do next"}
            action={<More to={link("Issues")}>All issues</More>}
          >
            {next.length ? (
              <ul className="next">
                {next.slice(0, 8).map((x) => (
                  <li key={x.ID}>
                    <a href={link("Issues", { id: x.ID })}>
                      <Due p={x.Body} />
                      <span>
                        <b>{x.Body.Title}</b>
                        <small>{reasons(x).join(" · ")}</small>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Nothing is waiting for review.</Empty>
            )}
          </Panel>
          <Assistant list={list} />
        </div>
      )}
      <Panel
        title={"Last " + (full ? "24 hours" : age(d.At - before.At) || "check")}
      >
        <div className="figures">
          {recent.map((x) => (
            <a key={x.name} href={x.to}>
              <strong>{x.value}</strong>
              <small>{x.name}</small>
            </a>
          ))}
        </div>
      </Panel>
      <div className="grid">
        <Panel
          title="Most affected providers"
          action={<More to={link("Providers")}>All providers</More>}
        >
          <div className="bars">
            {providers.slice(0, 7).map(([name, v]) => (
              <a key={name} href={link("Providers", { origin: name })}>
                <b title={name}>{name}</b>
                <div>
                  <div
                    style={{ width: (100 * v[2]) / providers[0][1][2] + "%" }}
                  />
                </div>
                <span>{n(v[2])}</span>
              </a>
            ))}
            {!providers.length && <Empty>No affected streams</Empty>}
          </div>
        </Panel>
        <Panel
          title="Healthy measurements over time"
          action={<More to={link("Changelog")}>History</More>}
        >
          <Trend history={h} value={(s) => s.Good} />
        </Panel>
      </div>
      <Panel
        title="Open incidents"
        action={
          <More to={link("Incidents", { status: "Open" })}>
            {`All ${open.length}`}
          </More>
        }
      >
        {open.length ? (
          <Issues issues={open.slice(0, 6)} now={d.At} />
        ) : (
          <Empty>No open incidents</Empty>
        )}
      </Panel>
    </>
  );
}
