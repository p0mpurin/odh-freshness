export type Stream = {
  Metric: string;
  Period: number;
  Expected: number;
  Seen: number;
  Status: string;
  Reason: string;
  Cadence?: number;
  Unit?: string;
  Since?: number;
  Incident?: string;
};
export type Member = {
  Type: string;
  Origin: string;
  Code: string;
  Metric: string;
  Period: number;
  At: number;
  Event: string;
};
export type Movement = { At: number; Event: string; Count: number };
export type Gap = { From: number; To: number; Attempts: number; Cause: string };
export type Monitor = {
  Runs: number;
  Failed: number;
  Gaps: Gap[];
  APIs: {
    Name: string;
    Checks: number;
    Usable: number;
    Online: number;
    Timeout: number;
    P50: number;
    P95: number;
    Outages: Gap[];
    Series: { At: number; Millis: number; Problem: string }[];
  }[];
};
export type Station = {
  Type: string;
  Origin: string;
  Code: string;
  Name: string;
  Lat: number;
  Lon: number;
  Status: string;
  Streams: Stream[] | null;
  Seen: number;
  Flags?: string[];
  Feed?: string;
};
export type Issue = {
  ID: string;
  Title: string;
  Origin: string;
  Status: string;
  Severity: string;
  Cause: string;
  Confidence: string;
  Action: string;
  First: number;
  Closed: number;
  Last: number;
  Count: number;
  Types: string[] | null;
  Metrics: string[] | null;
  Timeline: string[];
  Evidence?: string[];
  Peak?: number;
  Onset?: number;
};
export type Probe = {
  Shape?: string;
  Change?: string;
  Name: string;
  URL: string;
  Code: number;
  ContentType: string;
  Problem: string;
  Millis: number;
  Bytes: number;
  Failures: number;
  LastOK: number;
  Valid: boolean;
  Timeout: boolean;
};
export type Summary = {
  Probes?: Probe[];
  At: number;
  Stations: number;
  Streams: number;
  Good: number;
  Bad: number;
  Active: number;
  ByStatus: Record<string, number>;
  Types: Record<string, number>;
  Providers: Record<string, [number, number, number]>;
  Errors: string[] | null;
};
export type Notice = {
  Name: string;
  Type: string;
  Description: string;
  Source: string;
  DeprecationDate: string;
  RemovedAfter: string;
};
export type Snapshot = Summary & {
  Catalog?: {
    Items: {
      ID: string;
      Shortname: string;
      StationType: string;
      Origin: string;
      Deprecated: boolean;
    }[];
    Warning: string;
    Checked: number;
  };
  Registry?: {
    Entries: Notice[];
    Changes?: string[];
    Checked: number;
    Warnings?: string[];
  };
  Feeds?: {
    Origin: string;
    URL: string;
    Problem: string;
    Listed: number;
    Absent: number;
    Extra: number;
    Examples?: string[];
  }[];
  Rows: Station[];
  Incidents: Issue[] | null;
  Interval: number;
};
export type View = { d: Snapshot; h: Summary[]; q: Record<string, string> };
export const n = (v: number) => v.toLocaleString("en-US");
export const date = (v: number) =>
  v
    ? new Date(v * 1000).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: localStorage.zone || undefined,
      })
    : "—";
export const age = (s: number) =>
  s < 0
    ? "Future"
    : s < 60
      ? Math.round(s) + "s"
      : s < 3600
        ? Math.floor(s / 60) + "m"
        : s < 86400
          ? Math.floor(s / 3600) + "h"
          : Math.floor(s / 86400) + "d";
// Healthy is ink and trouble is red, so colour always means "look here".
export const color: Record<string, string> = {
  Healthy: "var(--ink)",
  Recovered: "var(--calm)",
  Delayed: "var(--warn)",
  Stale: "var(--red)",
  Silent: "var(--deep)",
  Anomaly: "var(--warn)",
  Missing: "var(--deep)",
  Partial: "var(--warn)",
  Warning: "var(--warn)",
  Critical: "var(--red)",
  Confirmed: "var(--red)",
  Investigating: "var(--warn)",
  Retired: "var(--mute)",
};
// The map draws on a canvas, which needs the resolved colour.
export const paint = (s: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(
    (color[s] || "var(--mute)").slice(4, -1),
  );
export const bad = (s: string) =>
  ["Stale", "Silent", "Delayed", "Anomaly", "Missing"].includes(s);
export const key = (r: Pick<Station, "Type" | "Origin" | "Code">) =>
  JSON.stringify([r.Type, r.Origin, r.Code]);
export const published = import.meta.env.MODE === "pages";
export const params = () => {
  const q = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (published) delete q.at;
  return q;
};
export function link(view: string, state: Record<string, string> = {}) {
  const { range = localStorage.range, at } = params();
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries({ range, at, view, ...state }))
    if (v) query.set(k, v);
  return "#" + query;
}
export function change(values: Record<string, string>) {
  let q = params();
  location.hash = link(q.view || "Overview", { ...q, page: "", ...values });
}
export function download(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([typeof data === "string" ? data : JSON.stringify(data, null, 2)]),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function match(q: string, ...fields: string[]) {
  return !q || fields.join(" ").toLowerCase().includes(q.toLowerCase());
}
export async function get<T>(path: string): Promise<T | null> {
  if (published) {
    const url = new URL(path, location.origin);
    const name = url.pathname.replace(/^\/api\//, "");
    if (
      ![
        "snapshot",
        "history",
        "compatibility",
        "live",
        "changes",
        "trend",
        "issues",
        "monitor",
      ].includes(name)
    )
      throw Error("Unavailable in the public snapshot");
    const range = url.searchParams.get("days");
    const file =
      name === "monitor"
        ? "monitor-" +
          (range && ["1", "7", "30"].includes(range) ? range : "7") +
          ".json"
        : name === "snapshot"
          ? "snapshot.bin"
          : name + ".json";
    const r = await fetch(publishedURL(file), { credentials: "omit" });
    if (!r.ok || !r.body) throw Error("Snapshot unavailable");
    if (name === "snapshot")
      return new Response(
        r.body.pipeThrough(new DecompressionStream("gzip")),
      ).json();
    const value = await r.json();
    if (name === "issues") {
      value.AI = { Enabled: false };
      for (const row of value.Issues) row.State = "New";
    }
    return value;
  }
  const r = await fetch(path);
  if (r.status === 204) return null;
  if (!r.ok) throw Error("Request failed");
  return r.json();
}
export function publishedURL(file: string) {
  return new URL("../pulse-snapshots/" + file, location.href);
}
