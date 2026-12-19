import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pin, PinOff } from "lucide-react";
import {
  age,
  published,
  bad,
  date,
  get,
  key,
  link,
  match,
  n,
  type Station,
  type Stream,
  type View,
} from "./data";
import { Empty, Panel, SearchBox } from "./shared";
import { More } from "./assistant";

type Reading = {
  Type: string;
  Origin: string;
  Code: string;
  Name: string;
  Lat: number;
  Lon: number;
  Town?: string;
  Value: number;
  Capacity?: number;
  Unit?: string;
  At: number;
  Late?: boolean;
};
type Weather = {
  Code: string;
  Name: string;
  Lat: number;
  Lon: number;
  Altitude: number;
  Temperature: number | null;
  Wind?: number;
  Snow?: number;
  At: number;
  SeriesAt: number;
};
type Current = {
  At: number;
  Weather: Weather[] | null;
  Parking: Reading[] | null;
  Charging: Reading[] | null;
  Bikes: Reading[] | null;
  Water: Reading[] | null;
  Problems?: string[];
};

export const useLive = (on = true) =>
  useQuery({
    queryKey: ["live"],
    queryFn: () => get<Current>("/api/live"),
    enabled: on,
    refetchInterval: 300000,
    staleTime: 60000,
  });

const at = (x: Pick<Reading, "Type" | "Origin" | "Code">) =>
  link("Live", { id: key(x) });
const weatherAt = (w: Weather) =>
  at({ Type: "MeteoStation", Origin: "SIAG", Code: w.Code });
const clock = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: localStorage.zone || undefined,
  });
const degrees = (v: number) => v.toFixed(1).replace("-", "−") + "°";
const total = (list: Reading[], f: (x: Reading) => number) =>
  list.reduce((a, x) => a + f(x), 0);
function group<T>(list: T[], name: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(name(x), [...(m.get(name(x)) || []), x]);
  return m;
}
const median = (v: number[]) =>
  v.length ? v.toSorted((a, b) => a - b)[Math.floor(v.length / 2)] : 0;

// freezing finds the height where the stations go from thaw to frost, looking
// down from the top. Valleys can be colder than the slopes above them.
export function freezing(list: Weather[]): number | null {
  const steps = new Map<number, number[]>();
  for (const w of list)
    if (w.Temperature !== null) {
      const s = Math.floor(w.Altitude / 250);
      steps.set(s, [...(steps.get(s) || []), w.Temperature]);
    }
  const bands = [...steps]
    .filter(([, v]) => v.length > 1)
    .map(([s, v]) => [s * 250 + 125, median(v)])
    .sort((a, b) => b[0] - a[0]);
  for (let i = 1; i < bands.length; i++) {
    const [high, cold] = bands[i - 1],
      [low, warm] = bands[i];
    if (cold < 0 && warm >= 0)
      return (
        Math.round((low + ((high - low) * warm) / (warm - cold)) / 10) * 10
      );
  }
  return null;
}

const distance = (a: Weather, b: Weather) =>
  Math.hypot((a.Lat - b.Lat) * 111, (a.Lon - b.Lon) * 76);

// odd lists stations far from what their neighbours at a similar height read.
export function odd(list: Weather[]) {
  return list.flatMap((w) => {
    if (w.Temperature === null) return [];
    const near = list.filter(
      (x) =>
        x !== w &&
        x.Temperature !== null &&
        Math.abs(x.Altitude - w.Altitude) < 300 &&
        distance(x, w) < 35,
    );
    const usual = median(near.map((x) => x.Temperature!));
    return near.length > 2 && Math.abs(w.Temperature - usual) > 7
      ? [{ w, usual, near: near.length }]
      : [];
  });
}

const narrow = () => matchMedia("(max-width: 700px)").matches;

// The skyline is the outline of the weather stations: each one is a summit at
// its real altitude and longitude, seen from the south.
export function Skyline({ list }: { list: Weather[] }) {
  const [small, setSmall] = useState(narrow);
  useEffect(() => {
    const q = matchMedia("(max-width: 700px)");
    const f = () => setSmall(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  const wide = small ? 520 : 1240,
    tall = small ? 400 : 430,
    step = small ? 7.4 : 8,
    floor = tall - 26,
    peak = 46;
  const shape = useMemo(() => {
    const west = Math.min(...list.map((w) => w.Lon)),
      east = Math.max(...list.map((w) => w.Lon)),
      top = Math.max(...list.map((w) => w.Altitude));
    const side = small ? 20 : 40;
    const x = (w: Weather) =>
      side + ((w.Lon - west) / (east - west)) * (wide - 2 * side);
    const y = (m: number) => floor - (m / top) * (floor - peak);
    const ice = freezing(list);
    const fall = (small ? 22 : 11.5) * (top / 3000);
    let snow = "",
      rock = "";
    for (let cx = step / 2; cx < wide; cx += step) {
      let high = 0;
      for (const w of list)
        high = Math.max(high, w.Altitude - fall * Math.abs(x(w) - cx));
      const crest = y(high);
      for (let cy = floor; cy > crest; cy -= step) {
        const start = ice === null ? crest : Math.max(crest, y(ice));
        const depth = Math.min(1, (cy - (cy < start ? crest : start)) / 120);
        const frozen = ice === null ? false : cy < y(ice);
        const r = frozen ? 3.1 - depth * 1.3 : 2.6 - depth * 1.7;
        const dot = `M${(cx - r).toFixed(1)},${cy.toFixed(1)}a${r.toFixed(1)},${r.toFixed(1)} 0 1,0 ${(2 * r).toFixed(1)},0a${r.toFixed(1)},${r.toFixed(1)} 0 1,0 ${(-2 * r).toFixed(1)},0`;
        if (frozen) snow += dot;
        else rock += dot;
      }
    }
    const crest = (px: number) =>
      y(Math.max(...list.map((w) => w.Altitude - fall * Math.abs(x(w) - px))));
    // Label the summits first, then whatever still has room.
    const placed: { x: number; y: number; w: Weather }[] = [];
    for (const w of list
      .filter((w) => w.Temperature !== null)
      .toSorted((a, b) => b.Altitude - a.Altitude)) {
      const p = { x: x(w), y: y(w.Altitude) - 10, w };
      const room = small ? 96 : 118;
      if (
        p.x > 34 &&
        p.x < wide - 34 &&
        placed.length < (small ? 6 : 11) &&
        placed.every((o) => Math.abs(o.x - p.x) > room * 0.8) &&
        // The text must stand clear of the slopes beside it and of the line.
        (ice === null || p.y < y(ice) - 14) &&
        [-24, -12, 12, 24].every((dx) => crest(p.x + dx) > p.y - 2)
      )
        placed.push(p);
    }
    return { snow, rock, placed, ice, level: ice === null ? 0 : y(ice) };
  }, [list, small]);
  return (
    <svg
      className="skyline"
      viewBox={`0 0 ${wide} ${tall}`}
      role="img"
      aria-label={`Outline of ${list.length} weather stations by altitude${shape.ice === null ? "" : `. It freezes above about ${n(shape.ice)} metres`}`}
    >
      <path d={shape.rock} className="rock" />
      <path d={shape.snow} className="snow" />
      {shape.ice !== null && (
        <g className="ice">
          <path d={`M0,${shape.level}H${wide}`} />
          <text x={small ? 8 : 0} y={shape.level + 25}>
            0 °C
          </text>
          <text
            x={wide - (small ? 8 : 0)}
            y={shape.level + 25}
            textAnchor="end"
          >
            {n(shape.ice)} m
          </text>
        </g>
      )}
      {shape.placed.map(({ x, y, w }) => (
        <a key={w.Code} href={weatherAt(w)}>
          <text x={x} y={y - 3} textAnchor="middle">
            {degrees(w.Temperature!)}
          </text>
          <title>{`${w.Name} · ${n(w.Altitude)} m`}</title>
        </a>
      ))}
    </svg>
  );
}

export function Poster({ d, more }: { d: Current; more?: boolean }) {
  const weather = d.Weather || [],
    parking = (d.Parking || []).filter((x) => !x.Late && plausible(x)),
    charging = d.Charging || [],
    bikes = d.Bikes || [];
  const warm = weather.filter((w) => w.Temperature !== null);
  const cold = warm.toSorted((a, b) => a.Temperature! - b.Temperature!);
  const snow = weather
    .filter((w) => w.Snow)
    .toSorted((a, b) => b.Snow! - a.Snow!)[0];
  const facts: [string, string, string][] = [];
  if (parking.length)
    facts.push([
      n(total(parking, (x) => x.Value)),
      `free parking spaces in ${parking.length} car parks`,
      link("Live", { show: "parking" }),
    ]);
  if (cold.length > 1)
    facts.push([
      degrees(cold[0].Temperature!),
      `coldest, ${cold[0].Name}. Warmest ${degrees(cold.at(-1)!.Temperature!)}, ${cold.at(-1)!.Name}`,
      weatherAt(cold[0]),
    ]);
  if (snow)
    facts.push([
      snow.Snow + " cm",
      `deepest snow, ${snow.Name} at ${n(snow.Altitude)} m`,
      weatherAt(snow),
    ]);
  if (charging.length)
    facts.push([
      n(total(charging, (x) => x.Value)),
      `charging points free at ${n(charging.length)} stations`,
      link("Live", { show: "charging" }),
    ]);
  else if (bikes.length)
    facts.push([
      n(total(bikes, (x) => x.Value)),
      "shared bikes ready in Bolzano",
      link("Live"),
    ]);
  return (
    <div className="poster">
      <header>
        <h2>
          {published ? "South Tyrol · " + date(d.At) : "South Tyrol right now"}
        </h2>
        {more ? (
          <More to={link("Live")}>
            {published ? "All readings" : "All live readings"}
          </More>
        ) : (
          <span>Read at {clock(d.At)}</span>
        )}
      </header>
      {weather.length > 10 && (
        <>
          <Skyline list={weather} />
          <small>
            Skyline of {weather.length} weather stations at their real altitude,
            from west to east. White is frost, green is above freezing.
          </small>
        </>
      )}
      <div className="facts">
        {facts.map(([value, text, to]) => (
          <a key={text} href={to}>
            <strong>{value}</strong>
            <span>{text}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

const plausible = (x: Reading) =>
  x.Value >= 0 && !(x.Capacity && x.Value > Math.abs(x.Capacity) * 1.05);

// Few car parks name their town, so the nearest centre decides.
const towns: [string, number, number, number][] = [
  ["Bolzano", 46.495, 11.345, 4],
  ["Merano", 46.668, 11.16, 4],
  ["Bressanone", 46.716, 11.655, 4],
  ["Brunico", 46.797, 11.937, 3],
  ["Val Gardena", 46.558, 11.73, 7.5],
  ["Siusi", 46.551, 11.57, 4],
  ["Appiano", 46.412, 11.245, 3],
];
function town(x: Reading) {
  let best = ["Elsewhere", 1];
  for (const [name, lat, lon, reach] of towns) {
    const far = Math.hypot((x.Lat - lat) * 111, (x.Lon - lon) * 76) / reach;
    if (far < Number(best[1])) best = [name, far];
  }
  return String(best[0]);
}
const tidy = (s: string) =>
  s
    .replace(/^(?:P\d+\s*[-–]\s*)/, "")
    .replace(/^(?:par(?:cheggi[oa]?|ceggio|king))\s+(?=\S)/i, "")
    .replace(/^\+\s*/, "")
    .trim();
const proper = (s: string) =>
  s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());

const Flaps = ({ v }: { v: number }) => (
  <span className="flaps" aria-label={String(v)}>
    {String(v)
      .padStart(4, " ")
      .split("")
      .map((c, i) => (
        <b key={i} aria-hidden="true">
          {c === " " ? "" : c}
        </b>
      ))}
  </span>
);

function Board({ list, now }: { list: Reading[]; now: number }) {
  const [area, setArea] = useState(""),
    [every, setEvery] = useState(false);
  const q = new URLSearchParams(location.hash.slice(1)).get("q") || "";
  const all = list.filter((x) => plausible(x) && now - x.At < 30 * 86400);
  const areas = [...group(all, town)].sort(
    (a, b) =>
      Number(a[0] === "Elsewhere") - Number(b[0] === "Elsewhere") ||
      b[1].length - a[1].length,
  );
  const rows = all
    .filter((x) => (!area || town(x) === area) && match(q, x.Name, town(x)))
    .sort(
      (a, b) =>
        Number(!!a.Late) - Number(!!b.Late) ||
        tidy(a.Name).localeCompare(tidy(b.Name)),
    );
  return (
    <>
      <div className="tools">
        <div className="tabs">
          {["", ...areas.map((a) => a[0])].map((name) => (
            <button
              key={name}
              aria-pressed={area === name}
              onClick={() => setArea(name)}
            >
              {name || "All"}
            </button>
          ))}
        </div>
        <SearchBox placeholder="Find a car park" />
      </div>
      <div className="board">
        {rows.slice(0, every || area || q ? 500 : 24).map((x) => (
          <a
            key={key(x)}
            href={at(x)}
            className={x.Late ? "late" : x.Value < 1 ? "full" : ""}
            title={x.Name + " · " + date(x.At)}
          >
            <span>
              <b>{tidy(x.Name)}</b>
              <small>
                {x.Late
                  ? "Last reading " + age(now - x.At) + " ago"
                  : town(x) + (x.Capacity ? " · of " + n(x.Capacity) : "")}
              </small>
            </span>
            {!!x.Capacity && (
              <meter
                min={0}
                max={x.Capacity}
                value={x.Capacity - x.Value}
                title={`${Math.round(100 - (100 * x.Value) / x.Capacity)}% full`}
              />
            )}
            <Flaps v={x.Value} />
          </a>
        ))}
        {!rows.length && <p>No car park matches.</p>}
      </div>
      {!every && !area && !q && rows.length > 24 && (
        <button className="all" onClick={() => setEvery(true)}>
          Show all {rows.length} car parks
        </button>
      )}
    </>
  );
}

function Bars({
  rows,
  unit = "",
  plain,
}: {
  rows: { name: string; note?: string; value: number; to: string }[];
  unit?: string;
  // Gauges have different zero points, so their bars would not compare.
  plain?: boolean;
}) {
  const high = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className={plain ? "bars plain" : "bars calm"}>
      {rows.map((r) => (
        <a key={r.to + r.name} href={r.to}>
          <b title={r.name}>
            {r.name}
            {r.note && <small>{r.note}</small>}
          </b>
          <div hidden={plain}>
            <div style={{ width: (100 * r.value) / high + "%" }} />
          </div>
          <span>
            {n(r.value)}
            {unit}
          </span>
        </a>
      ))}
      {!rows.length && <Empty>No current values</Empty>}
    </div>
  );
}

// Doubts are readings that arrive on time but cannot be right, or look wrong.
function doubts(d: Current, rows: Station[]) {
  const list: { name: string; text: string; to: string }[] = [];
  for (const x of d.Parking || [])
    if (!plausible(x))
      list.push({
        name: x.Name,
        text:
          `Reports ${n(x.Value)} free spaces` +
          (x.Value < 0 ? "" : ` with a capacity of ${n(x.Capacity!)}`) +
          (x.Late ? `, last sent ${age(d.At - x.At)} ago` : ""),
        to: at(x),
      });
  for (const { w, usual, near } of odd(d.Weather || []))
    list.push({
      name: w.Name,
      text: `${degrees(w.Temperature!)} while ${near} stations nearby at a similar height read about ${degrees(usual)}`,
      to: weatherAt(w),
    });
  const bikes = total(d.Bikes || [], (x) => x.Value),
    racks = total(d.Bikes || [], (x) => x.Capacity || 0);
  if (racks > 50 && bikes < racks * 0.05)
    list.push({
      name: "Bike sharing Bolzano",
      text: `${n(bikes)} ${bikes === 1 ? "bike" : "bikes"} for ${n(racks)} places at ${d.Bikes!.length} stations. The service may be paused or the feed wrong`,
      to: link("Stations", {
        type: "BikesharingStation",
        origin: "BIKE_SHARING_BOLZANO",
      }),
    });
  const same = new Set(
    rows
      .filter((r) => r.Flags?.some((f) => /^constant · free ·/.test(f)))
      .map(key),
  );
  for (const x of d.Parking || [])
    if (!x.Late && plausible(x) && same.has(key(x)))
      list.push({
        name: x.Name,
        text: `${n(x.Value)} free, unchanged for at least 12 updates`,
        to: at(x),
      });
  return list;
}

function Agreement({ list }: { list: Weather[] }) {
  const both = list.filter((w) => w.SeriesAt);
  const behind = both.map((w) => w.At - w.SeriesAt);
  const gone = both.filter((w) => w.At - w.SeriesAt > 86400);
  if (both.length < 5) return <Empty>Not enough stations to compare.</Empty>;
  return (
    <article>
      <div className="checks">
        <span>
          <b>{Math.round(median(behind) / 60)} min</b>
          <small>the Time Series API is behind right now</small>
        </span>
        <span>
          <b>
            {gone.length} of {both.length}
          </b>
          <small>stations stopped in one API only</small>
        </span>
      </div>
      <p>
        Open Data Hub publishes these weather stations in two APIs. The Content
        API has the newer temperature. Use it when the last hour matters.
      </p>
      {gone.map((w) => (
        <a className="line row" key={w.Code} href={weatherAt(w)}>
          <b>{w.Name}</b>
          <small>{age(w.At - w.SeriesAt)} behind in the Time Series API</small>
        </a>
      ))}
    </article>
  );
}

export function Live({ d: snap, q }: View) {
  const { data: d, isError, refetch } = useLive();
  useEffect(() => {
    if (d && q.show) document.getElementById(q.show)?.scrollIntoView();
  }, [!!d, q.show]);
  if (!d)
    return (
      <Empty>
        {isError ? (
          <>
            Open Data Hub did not answer.{" "}
            <button onClick={() => refetch()}>Try again</button>
          </>
        ) : (
          "Asking Open Data Hub for current values…"
        )}
      </Empty>
    );
  const now = Date.now() / 1000;
  const snow = (d.Weather || [])
    .filter((w) => w.Snow)
    .sort((a, b) => b.Snow! - a.Snow!);
  const water = (d.Water || []).filter(
    (x) => now - x.At < 3 * 3600 && x.Value > 0,
  );
  const cities = [...group(d.Charging || [], (x) => x.Town || "Unknown")]
    .map(([name, list]) => ({
      name: proper(name),
      note: "of " + n(total(list, (x) => x.Capacity || 0)),
      value: total(list, (x) => x.Value),
      size: total(list, (x) => x.Capacity || 0),
      to: link("Stations", {
        type: "EChargingStation",
        origin: list[0].Origin,
      }),
    }))
    .sort((a, b) => b.size - a.size);
  const strange = doubts(d, snap.Rows);
  return (
    <>
      {d.Problems?.length ? (
        <div className="notice">{d.Problems.join(" ")}</div>
      ) : null}
      {!published && <Pinned />}
      <Poster d={d} />
      <div id="parking">
        <Panel title="Free parking spaces">
          <Board list={d.Parking || []} now={now} />
        </Panel>
      </div>
      <div className="grid">
        <Panel title="Readings that look wrong">
          {strange.length ? (
            strange.slice(0, 12).map((x) => (
              <a className="line row" key={x.to + x.text} href={x.to}>
                <b>{x.name}</b>
                <small>{x.text}</small>
              </a>
            ))
          ) : (
            <Empty>Nothing stands out in the current values.</Empty>
          )}
        </Panel>
        <Panel title="Same sensors, two APIs">
          <Agreement list={d.Weather || []} />
        </Panel>
      </div>
      <div className="grid">
        <Panel title="Snow depth">
          <Bars
            unit=" cm"
            rows={snow.slice(0, 10).map((w) => ({
              name: w.Name,
              note: n(w.Altitude) + " m",
              value: w.Snow!,
              to: weatherAt(w),
            }))}
          />
        </Panel>
        <Panel title="River levels">
          <Bars
            plain
            unit=" cm"
            rows={water
              .toSorted((a, b) => b.Value - a.Value)
              .slice(0, 10)
              .map((x) => ({
                name: x.Name === x.Name.toUpperCase() ? proper(x.Name) : x.Name,
                value: x.Value,
                to: at(x),
              }))}
          />
        </Panel>
      </div>
      <div className="grid" id="charging">
        <Panel title="Free charging points">
          <Bars rows={cities.slice(0, 10)} />
        </Panel>
        <Panel title="Strongest wind">
          <Bars
            unit=" km/h"
            rows={(d.Weather || [])
              .filter((w) => w.Wind)
              .sort((a, b) => b.Wind! - a.Wind!)
              .slice(0, 10)
              .map((w) => ({
                name: w.Name,
                note: n(w.Altitude) + " m",
                value: w.Wind!,
                to: weatherAt(w),
              }))}
          />
        </Panel>
      </div>
      <p>
        Values come straight from Open Data Hub and refresh every five minutes.
        Select any of them for its history and the request behind it.
      </p>
    </>
  );
}

/* One station: current values, charts and pins. */

type Value = {
  Metric: string;
  Unit: string;
  Period: number;
  At: number;
  Value: number | string | boolean | null;
};
type Pinned = {
  Type: string;
  Origin: string;
  Code: string;
  Name: string;
  Metric: string;
  Period: number;
};

const query = (s: Pick<Station, "Type" | "Origin" | "Code">) =>
  new URLSearchParams({ type: s.Type, origin: s.Origin, code: s.Code });
const useReadings = (s: Pick<Station, "Type" | "Origin" | "Code">) =>
  useQuery({
    queryKey: ["readings", key(s)],
    queryFn: () => get<Value[]>("/api/readings?" + query(s)),
    staleTime: 60000,
    refetchInterval: 300000,
  });
const written = (v?: Value) =>
  !v || v.Value === null
    ? "—"
    : typeof v.Value === "number"
      ? v.Value.toLocaleString("en-US", { maximumFractionDigits: 2 }) +
        (v.Unit ? " " + v.Unit : "")
      : String(v.Value);

function pins(): Pinned[] {
  try {
    const v = JSON.parse(localStorage.pins || "[]");
    return Array.isArray(v) ? v.slice(0, 12) : [];
  } catch {
    return [];
  }
}
const pinKey = (p: Pinned) => key(p) + p.Metric + p.Period;
function usePins(): [Pinned[], (p: Pinned) => void] {
  const [list, set] = useState(pins);
  useEffect(() => {
    const f = () => set(pins());
    addEventListener("pins", f);
    return () => removeEventListener("pins", f);
  }, []);
  return [
    list,
    (p) => {
      const rest = pins().filter((x) => pinKey(x) !== pinKey(p));
      localStorage.pins = JSON.stringify(
        rest.length < pins().length ? rest : [p, ...rest].slice(0, 12),
      );
      dispatchEvent(new Event("pins"));
    },
  ];
}

function PinnedValue({ p }: { p: Pinned }) {
  const { data } = useReadings(p);
  const v = data?.find((x) => x.Metric === p.Metric && x.Period === p.Period);
  return (
    <a href={link("Live", { id: key(p) })}>
      <strong>{data ? written(v) : "…"}</strong>
      <span>
        {p.Name} · {p.Metric}
        {v &&
          " · " +
            (v.At > Date.now() / 1000
              ? "for " + date(v.At)
              : age(Date.now() / 1000 - v.At) + " ago")}
      </span>
    </a>
  );
}
export function Pinned() {
  const [list] = usePins();
  return list.length ? (
    <Panel title="Pinned readings">
      <div className="pinned">
        {list.map((p) => (
          <PinnedValue key={pinKey(p)} p={p} />
        ))}
      </div>
    </Panel>
  ) : null;
}

function Chart({ s, m }: { s: Station; m: Stream }) {
  const [days, setDays] = useState("1"),
    [spot, setSpot] = useState(-1);
  const box = useRef<SVGSVGElement>(null);
  const { data, isError } = useQuery({
    queryKey: ["series", key(s), m.Metric, m.Period, days],
    queryFn: () =>
      get<[number, number][]>(
        `/api/series?${query(s)}&${new URLSearchParams({ metric: m.Metric, period: String(m.Period), days })}`,
      ),
    staleTime: 300000,
  });
  const points = data || [];
  const low = Math.min(...points.map((p) => p[1])),
    high = Math.max(...points.map((p) => p[1]));
  const from = points[0]?.[0] || 0,
    to = points.at(-1)?.[0] || 1;
  const x = (t: number) => ((t - from) / (to - from || 1)) * 640;
  const y = (v: number) =>
    high === low ? 70 : 130 - ((v - low) / (high - low)) * 120;
  const p = points[spot];
  return (
    <div className="chart">
      <div className="tabs">
        {[
          ["1", "24 hours"],
          ["7", "7 days"],
        ].map(([v, name]) => (
          <button key={v} aria-pressed={days === v} onClick={() => setDays(v)}>
            {name}
          </button>
        ))}
        <span>
          {p
            ? `${date(p[0])} · ${n(p[1])} ${m.Unit || ""}`
            : points.length > 1
              ? `${n(low)} to ${n(high)} ${m.Unit || ""} · ${n(points.length)} readings`
              : ""}
        </span>
      </div>
      {isError ? (
        <p>History unavailable</p>
      ) : !data ? (
        <p>Loading…</p>
      ) : points.length < 2 ? (
        <p>No numbers were reported in this time.</p>
      ) : (
        <svg
          ref={box}
          viewBox="0 0 640 140"
          preserveAspectRatio="none"
          role="img"
          aria-label={`${m.Metric} from ${n(low)} to ${n(high)} ${m.Unit || ""}`}
          onPointerLeave={() => setSpot(-1)}
          onPointerMove={(e) => {
            const r = box.current!.getBoundingClientRect();
            const t = from + ((e.clientX - r.left) / r.width) * (to - from);
            let best = 0;
            points.forEach((v, i) => {
              if (Math.abs(v[0] - t) < Math.abs(points[best][0] - t)) best = i;
            });
            setSpot(best);
          }}
        >
          <path
            d={
              "M" +
              points
                .map((v) => x(v[0]).toFixed(1) + "," + y(v[1]).toFixed(1))
                .join("L")
            }
          />
          {p && <path className="cursor" d={`M${x(p[0])},0V140`} />}
        </svg>
      )}
    </div>
  );
}

// StationValues shows what the API returns now next to Pulse's verdict.
export function StationValues({
  s,
  report,
}: {
  s: Station;
  report: (m: Stream) => ReactNode;
}) {
  const { data, isError } = useReadings(s);
  const [list, toggle] = usePins();
  // What was measured comes before forecasts, and current before stopped.
  const rank = (m: Stream) =>
    /forecast|predict/i.test(m.Metric) ? 1 : bad(m.Status) ? 2 : 0;
  const streams = (s.Streams || []).toSorted(
    (a, b) => rank(a) - rank(b) || b.Seen - a.Seen,
  );
  const [open, setOpen] = useState(
    () => streams[0] && streams[0].Metric + streams[0].Period,
  );
  return (
    <>
      {isError && <p>Current values are unavailable right now.</p>}
      {streams.map((m) => {
        const v = data?.find(
          (x) => x.Metric === m.Metric && x.Period === m.Period,
        );
        const id = m.Metric + m.Period;
        const pin: Pinned = {
          Type: s.Type,
          Origin: s.Origin,
          Code: s.Code,
          Name: s.Name || s.Code,
          Metric: m.Metric,
          Period: m.Period,
        };
        const on = list.some((p) => pinKey(p) === pinKey(pin));
        const number = typeof v?.Value === "number";
        return (
          <div key={id} className="value">
            <div>
              <strong>{data ? written(v) : "…"}</strong>
              {number && (
                <button
                  className="quiet"
                  aria-expanded={open === id}
                  onClick={() => setOpen(open === id ? "" : id)}
                >
                  {open === id ? "Hide chart" : "Chart"}
                </button>
              )}
              <button
                className="quiet"
                aria-pressed={on}
                onClick={() => toggle(pin)}
              >
                {on ? <PinOff /> : <Pin />}
                {on ? "Unpin" : "Pin"}
              </button>
            </div>
            {number && open === id && <Chart s={s} m={m} />}
            {report(m)}
          </div>
        );
      })}
      {!streams.length && <p>No measurements observed</p>}
      <p>
        <a
          href={`https://mobility.api.opendatahub.com/v2/flat/${encodeURIComponent(s.Type)}/*/latest?${new URLSearchParams({ where: `scode.eq."${s.Code.replace(/[\\"]/g, "\\$&")}"` })}`}
        >
          Open this request in the API ↗
        </a>
      </p>
    </>
  );
}
