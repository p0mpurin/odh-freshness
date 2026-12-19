import { HistoryView } from "./history";
import { Registry } from "./registry";
import { Compatibility } from "./compatibility";
import { Worklist } from "./issues";
import { FileClock, CodeXml, ListChecks } from "lucide-react";
import { Health } from "./health";
import { Map, ShieldCheck } from "lucide-react";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
  useIsFetching,
} from "@tanstack/react-query";
import {
  LayoutDashboard,
  Radio,
  Database,
  Layers3,
  Activity,
  History,
  Settings,
  BookOpen,
  Search,
  Menu,
  Moon,
  Sun,
  Download,
  CalendarDays,
  TriangleAlert,
  RefreshCw,
  ChartLine,
  Gauge,
} from "lucide-react";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/geist-mono";
import "./style.css";
import {
  get,
  type View,
  type Snapshot,
  type Summary,
  params,
  published,
  publishedURL,
  age,
  date,
  key,
  match,
  link,
  change,
  download,
} from "./data";
import { Overview } from "./overview";
import { Incidents } from "./incidents";
import { Explore, StationSheet } from "./explore";
import { Live } from "./live";
import { Dialog, Empty, Panel } from "./shared";
import { Ask, useWorklist } from "./assistant";
const nav = [
  [
    "",
    [
      ["Overview", LayoutDashboard],
      ["Live", Gauge],
    ],
  ],
  ["", [["Issues", ListChecks]]],
  [
    "Monitor",
    [
      ["Incidents", TriangleAlert],
      ["Stations", Radio],
      ["Measurements", ChartLine],
      ["Datasets", Database],
      ["Providers", Layers3],
    ],
  ],
  [
    "Diagnostics",
    [
      ["API Health", Activity],
      ["Data Quality", ShieldCheck],
      ["Map", Map],
    ],
  ],
  [
    "Changes",
    [
      ["Deprecations", FileClock],
      ["Compatibility", CodeXml],
      ["Changelog", History],
    ],
  ],
  [
    "System",
    [
      ["Settings", Settings],
      ["Documentation", BookOpen],
    ],
  ],
] as const;
// One sentence per page, for people who open a shared link first.
const about: Record<string, string> = {
  Live: "The values Open Data Hub reports for South Tyrol: parking, weather, snow, rivers and charging.",
  Issues:
    "Problems Pulse found in Open Data Hub data and code, with evidence and a suggested fix.",
  Incidents:
    "Groups of stations that went late or silent together, with the likely place of the fault.",
  Stations: "Every sensor, car park and charger, and when it last sent data.",
  Measurements:
    "Each value a station reports, checked against how often it normally arrives.",
  Datasets: "The dataset list that Open Data Hub publishes.",
  Providers: "Who delivers the data, and how much of it arrives on time.",
  "API Health": "Whether the Open Data Hub APIs answer, and how fast.",
  "Data Quality": "Stations with positions or names that look wrong.",
  Map: "All stations with a position. Orange stations are late or have stopped.",
  Deprecations: "API fields and addresses that Open Data Hub plans to remove.",
  Changelog: "What changed between checks.",
};
const items = nav.flatMap(([, a]) => [...a]);
function Palette({
  d,
  ai,
  close,
}: {
  d?: Snapshot;
  ai: boolean;
  close: () => void;
}) {
  const [q, set] = useState(""),
    [asking, setAsking] = useState(false);
  if (asking)
    return (
      <Dialog small title="Ask Pulse" close={close}>
        <Ask first={q} />
      </Dialog>
    );
  const results = items.filter(([t]) => match(q, t)).map(([t]) => [t, link(t)]);
  if (q && d) {
    for (const i of d.Incidents || [])
      if (match(q, i.Title, i.ID))
        results.push([i.Title, link("Incidents", { id: i.ID })]);
    for (const o of Object.keys(d.Providers))
      if (match(q, o)) results.push([o, link("Providers", { origin: o })]);
    for (const r of d.Registry?.Entries || []) {
      if (results.length > 20) break;
      if (match(q, r.Name, r.Type))
        results.push([
          r.Name + " · " + r.Type,
          link("Deprecations", {
            q: r.Name,
            id: JSON.stringify([r.Type, r.Name, r.Source]),
          }),
        ]);
    }
    for (const r of d.Rows) {
      if (results.length > 30) break;
      if (match(q, r.Name, r.Code))
        results.push([
          r.Name + " · " + r.Code,
          link("Stations", { id: key(r) }),
        ]);
    }
  }
  return (
    <Dialog small title="Search Pulse" close={close}>
      <input
        autoFocus
        placeholder="Page, provider, incident or station"
        onKeyDown={(e) => {
          if (e.key === "Enter" && results.length) {
            location.hash = results[0][1];
            close();
          }
        }}
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {results.map(([name, url]) => (
        <a className="result" key={url} onClick={close} href={url}>
          {name}
        </a>
      ))}
      {ai && q.trim().length > 2 && (
        <button className="result" onClick={() => setAsking(true)}>
          Ask the assistant: {q}
        </button>
      )}
      {!results.length && !ai && <Empty>No results</Empty>}
    </Dialog>
  );
}
function Sheet({ d, id }: { d: Snapshot; id: string }) {
  const s = d.Rows.find((r) => key(r) === id);
  return s ? <StationSheet s={s} now={d.At} /> : null;
}
function App() {
  const [, setHash] = useState(location.hash),
    [search, setSearch] = useState(false),
    [open, setOpen] = useState(false),
    [dark, setDark] = useState(
      localStorage.theme ? localStorage.theme === "dark" : true,
    );
  const q = params(),
    view = q.view || (q.origin || q.date || q.feed ? "Stations" : "Overview"),
    range = q.range || localStorage.range || "7";
  useEffect(() => {
    if (q.range && ["1", "7", "30"].includes(q.range))
      localStorage.range = q.range;
  }, [q.range]);
  useEffect(() => {
    const route = () => {
      setHash(location.hash);
      setSearch(false);
      setOpen(false);
      if (!params().q) window.scrollTo(0, 0);
    };
    const resize = () => {
      if (innerWidth > 1000) setOpen(false);
    };
    window.addEventListener("resize", resize);
    const keyboard = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((x) => !x);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("hashchange", route);
    window.addEventListener("keydown", keyboard);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("hashchange", route);
      window.removeEventListener("keydown", keyboard);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  // Saved scans can be reviewed before the first measurement is collected.
  const reportsOnly = view === "Compatibility";
  const client = useQueryClient();
  const fetchingReports = useIsFetching({ queryKey: ["reports"] });
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () =>
      fetch(published ? publishedURL("health.json") : "/healthz").then((r) =>
        r.json(),
      ),
    refetchInterval: published ? 300000 : 30000,
    structuralSharing: false,
  });
  const own = !!health.data?.issues;
  const work = useWorklist(own);
  const latest = health.data?.last;
  const snapshot = useQuery({
    queryKey: ["snapshot", q.at || latest],
    queryFn: () =>
      get<Snapshot>(
        "/api/snapshot" + (q.at ? "?at=" + encodeURIComponent(q.at) : ""),
      ),
    enabled: !!latest && (!reportsOnly || search),
    staleTime: Infinity,
    gcTime: 30000,
    structuralSharing: false,
  });
  const history = useQuery({
    queryKey: ["history", latest, range, q.at],
    queryFn: () =>
      get<Summary[]>(
        "/api/history?days=" +
          (Number(range) +
            Math.ceil(
              Math.max(0, Date.now() / 1000 - Number(q.at || latest || 0)) /
                86400,
            )),
      ),
    enabled: !!latest && !reportsOnly,
    placeholderData: (old) => old,
  });
  const d = snapshot.data;
  const theme = (
    <button
      className="icon"
      aria-label="Toggle theme"
      onClick={() => {
        localStorage.theme = dark ? "light" : "dark";
        setDark(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  if (!d && !reportsOnly)
    return (
      <div className="loading">
        <Activity />
        <h2>Pulse</h2>
        {health.isError || snapshot.isError || health.data?.failed ? (
          "Monitor unavailable. " +
          (health.data?.problem || "Check the service log.")
        ) : q.at && snapshot.data === null ? (
          <a href={link("Overview", { at: "" })}>
            Snapshot expired · Open latest
          </a>
        ) : latest ? (
          "Loading measurements…"
        ) : (
          "Collecting the first snapshot…"
        )}
        <button onClick={() => location.reload()}>Retry</button>
        <a href={link("Compatibility", { at: "" })}>Review saved scans</a>
      </div>
    );
  const h = d
    ? (history.data || []).filter(
        (s) => s.At <= d.At && s.At >= d.At - 86400 * Number(range),
      )
    : [];
  if (d && !h.length) h.push(d);
  if (!q.view) q.view = view;
  if (q.feed === "listed") q.feed = "Listed";
  if (q.feed === "gone") q.feed = "Absent";
  const offline =
    health.isError ||
    !health.data?.ok ||
    (published && Date.now() / 1000 - latest > 2 * health.data?.interval);
  return (
    <>
      <aside
        onClick={(e) => {
          if ((e.target as Element).closest("a")) setOpen(false);
        }}
        className={open ? "show" : ""}
      >
        <a className="brand" href={link("Overview")}>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path
              className="wood"
              d="M8.2 13C11.8 14.2 14.1 16.2 14.1 20.2 14.1 26 10.4 30 2 30.6 7.6 28.2 10.2 25 10.2 20.6 10.2 17.8 9 16 6.8 14.8Z"
            />
            <path
              className="wood"
              d="M8.2 13C11.8 14.2 14.1 16.2 14.1 20.2 14.1 26 10.4 30 2 30.6 7.6 28.2 10.2 25 10.2 20.6 10.2 17.8 9 16 6.8 14.8Z"
              transform="translate(32) scale(-1 1)"
            />
            <path
              className="wood"
              d="M14.9 13.6H17.1C17.1 20.4 17.5 25.6 19 31L16 28.8 13 31C14.5 25.6 14.9 20.4 14.9 13.6Z"
            />
            <path
              d="M0 0C-5-2.8-5-8 0-12.4 5-8 5-2.8 0 0Z"
              transform="translate(16 13)"
            />
            <path
              d="M0 0C-5-2.8-5-8 0-12.4 5-8 5-2.8 0 0Z"
              transform="translate(8.6 14.4) rotate(-56) scale(.8)"
            />
            <path
              d="M0 0C-5-2.8-5-8 0-12.4 5-8 5-2.8 0 0Z"
              transform="translate(23.4 14.4) rotate(56) scale(.8)"
            />
          </svg>
          Pulse
        </a>
        <nav>
          {nav
            .filter(([, list]) => list[0][0] !== "Issues" || own)
            .map(([title, list]) => (
              <div key={title + list[0][0]}>
                {title && <h4>{title}</h4>}
                {list.map(([name, Icon]) => (
                  <a
                    key={name}
                    aria-current={view === name ? "page" : undefined}
                    href={link(name)}
                  >
                    <Icon />
                    {published && name === "Live" ? "Readings" : name}
                    {name === "Incidents" && d && <em>{d.Active}</em>}
                    {name === "Issues" && work.data && (
                      <em>
                        {
                          work.data.Issues.filter(
                            (x) => !x.Closed && x.State === "New",
                          ).length
                        }
                      </em>
                    )}
                  </a>
                ))}
              </div>
            ))}
        </nav>
        <div className="monitor">
          <i className={offline ? "red" : ""} />
          {published
            ? offline
              ? "Update delayed"
              : "Public snapshot"
            : offline
              ? "Monitor delayed"
              : "Monitor online"}
          {theme}
        </div>
      </aside>
      {open && (
        <button
          className="backdrop"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <main inert={open}>
        <div className="top">
          <button
            className="mobile icon"
            aria-label="Open navigation"
            onClick={() => setOpen(true)}
          >
            <Menu />
          </button>
          <button className="search" onClick={() => setSearch(true)}>
            <Search />
            <span>
              {work.data?.AI.Enabled ? "Search or ask Pulse" : "Search Pulse"}
            </span>
            <kbd>{navigator.platform.includes("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
          {reportsOnly ? (
            <button
              className="icon"
              title="Reload reports"
              aria-label="Reload reports"
              onClick={() =>
                client.invalidateQueries({ queryKey: ["reports"] })
              }
            >
              <RefreshCw className={fetchingReports ? "spinning" : ""} />
            </button>
          ) : (
            d && (
              <>
                <label className="range">
                  <CalendarDays />
                  <select
                    aria-label="History range"
                    value={range}
                    onChange={(e) => change({ range: e.target.value })}
                  >
                    <option value="1">Last 24 hours</option>
                    <option value="7">Last 7 days</option>
                    <option value="30">Last 30 days</option>
                  </select>
                </label>
                <button
                  className="icon"
                  title="Refresh snapshot"
                  aria-label="Refresh snapshot"
                  onClick={() => health.refetch()}
                >
                  <RefreshCw className={health.isFetching ? "spinning" : ""} />
                </button>
                <button
                  className="icon snapshot-download"
                  title="Export snapshot"
                  aria-label="Export snapshot"
                  onClick={() => download("pulse-" + d.At + ".json", d)}
                >
                  <Download />
                </button>
              </>
            )
          )}
        </div>
        <div className="content">
          {published && (
            <p className="public-info">
              Read-only ·{" "}
              {latest ? "Checked " + date(latest) : "Loading latest check"} ·{" "}
              <a href="./legacy/">Original freshness report ↗</a>
            </p>
          )}
          {reportsOnly ? (
            <Compatibility q={q} />
          ) : (
            d && (
              <SnapshotPage
                d={d}
                q={q}
                h={h}
                view={view}
                own={own}
                offline={offline}
                problem={health.data?.problem}
                historyError={history.isError}
                theme={theme}
                interval={health.data?.interval}
              />
            )
          )}
          <footer>
            Independent community project · Data from Open Data Hub{" "}
            <a href="./licenses.md">Licenses</a>{" "}
            <a href="https://github.com/p0mpurin/odh-freshness">Source ↗</a>
          </footer>
        </div>
      </main>
      {search && (
        <Palette
          d={d || undefined}
          ai={!!work.data?.AI.Enabled}
          close={() => setSearch(false)}
        />
      )}
    </>
  );
}
function SnapshotPage({
  d,
  h,
  q,
  view,
  own,
  offline,
  problem,
  historyError,
  theme,
  interval,
}: View & {
  view: string;
  own: boolean;
  offline: boolean;
  problem?: string;
  historyError: boolean;
  theme: React.ReactNode;
  interval?: number;
}) {
  const props = { d, q, h },
    now = Date.now() / 1000;
  return (
    <>
      {q.at && (
        <a className="notice" href={link(view, { at: "" })}>
          Viewing {date(d.At)} · Return to latest
        </a>
      )}
      {(offline || d.Errors?.length || historyError) && (
        <div className="notice">
          {offline
            ? `Monitor delayed. Showing the result from ${date(d.At)}. ${problem || ""} `
            : ""}
          {historyError ? "History unavailable. " : ""}
          {d.Errors?.join(" · ")}
        </div>
      )}
      <div className="heading">
        <div>
          {view !== "Overview" && (
            <h1>{published && view === "Live" ? "Readings" : view}</h1>
          )}
          {about[view] && <p className="about">{about[view]}</p>}
          <p title={date(d.At)} hidden={view === "Live"}>
            {view === "Overview" && (
              <>
                <i
                  className={
                    d.Bad || d.Active || offline || d.Errors?.length
                      ? "amber"
                      : ""
                  }
                />
                {offline
                  ? "Monitor delayed"
                  : d.Errors?.length
                    ? "Partial coverage"
                    : d.Bad
                      ? "Reporting delays"
                      : d.Active
                        ? "Open incidents"
                        : d.Good
                          ? "Reporting normally"
                          : "No rated streams"}
                <span>·</span>
              </>
            )}
            {q.at
              ? "Archived"
              : (published ? "Observed " : "Synced ") +
                age(now - d.At) +
                " ago"}
          </p>
        </div>
      </div>
      {view === "Overview" ? (
        <Overview {...props} own={own && !q.at} />
      ) : view === "Live" ? (
        <>
          <Live {...props} />
          {q.id && <Sheet d={d} id={q.id} />}
        </>
      ) : view === "Deprecations" ? (
        <Registry {...props} />
      ) : view === "Issues" ? (
        <Worklist {...props} />
      ) : view === "API Health" ? (
        <Health {...props} />
      ) : view === "Incidents" ? (
        <Incidents {...props} />
      ) : view === "Changelog" ? (
        <HistoryView {...props} />
      ) : view === "Settings" ? (
        <Panel title="Display preferences">
          <article>
            Appearance {theme} Time zone{" "}
            <select
              value={localStorage.zone || ""}
              onChange={(e) => {
                localStorage.zone = e.target.value;
                location.reload();
              }}
            >
              <option value="">Local</option>
              <option>UTC</option>
              <option>Europe/Rome</option>
            </select>
            <p>Monitoring interval · {age(interval ?? d.Interval)}</p>
          </article>
        </Panel>
      ) : view === "Documentation" ? (
        <Panel title="Reading the dashboard">
          <article>
            Each measurement and period is evaluated separately. A partial
            station has both good and affected streams. The default window is
            three periods or one hour, whichever is longer. Open a station for
            the evidence.
            <p>
              Investigating means a first detection. Confirmation and recovery
              require two checks. A delay alone cannot identify its cause.
            </p>
            <p>
              The date range applies to history, trends and recoveries. Current
              inventory reflects the selected snapshot.
            </p>
            <a href="https://docs.opendatahub.com/">
              Open Data Hub documentation ↗
            </a>
          </article>
        </Panel>
      ) : (
        <Explore {...props} />
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider
    client={
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      })
    }
  >
    <App />
  </QueryClientProvider>,
);
