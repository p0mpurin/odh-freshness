import { useQuery } from "@tanstack/react-query";
import { published } from "./data";
import {
  ArrowRight,
  ChevronRight,
  ChartNoAxesColumnIncreasing,
} from "lucide-react";
import {
  type View,
  type Issue,
  type Member,
  type Movement,
  link,
  n,
  age,
  change,
  download,
  date,
  match,
  get,
  key,
} from "./data";
import {
  Label,
  Table,
  Dialog,
  SearchBox,
  Filter,
  Panel,
  Empty,
} from "./shared";

export function Issues({ issues, now }: { issues: Issue[]; now: number }) {
  return (
    <Table
      rows={issues}
      cols={[
        "Incident",
        "Likely cause",
        "Severity",
        "Status",
        "Affected",
        "Duration",
        "",
      ]}
      render={(i) => (
        <>
          <td>
            <a className="strong" href={link("Incidents", { id: i.ID })}>
              {i.Title}
            </a>
          </td>
          <td title={i.Confidence + " confidence"}>{i.Cause}</td>
          <td>
            <span className={"severity " + i.Severity}>
              <ChartNoAxesColumnIncreasing />
              {i.Severity}
            </span>
          </td>
          <td>
            <Label s={i.Status} />
          </td>
          <td>{n(i.Count)}</td>
          <td>
            {i.First === now
              ? "Just detected"
              : age((i.Closed || now) - i.First)}
          </td>
          <td>
            <ChevronRight />
          </td>
        </>
      )}
    />
  );
}

const words: Record<string, string> = {
  joined: "joined",
  recovered: "recovered",
  returned: "failed again",
  moved: "moved to ongoing gaps",
};
const iso = (t: number) => new Date(t * 1000).toISOString();

function report(i: Issue, moves: Movement[]) {
  const bullets = (a: string[]) => a.map((x) => "- " + x).join("\n");
  return [
    "# " + i.Title,
    `${i.Severity} · ${i.Status} · ${n(i.Count)} affected (peak ${n(i.Peak || i.Count)})`,
    [
      `First detected ${iso(i.First)}`,
      i.Onset && `Streams last reported around ${iso(i.Onset)}`,
      i.Closed && `Closed ${iso(i.Closed)}`,
    ]
      .filter(Boolean)
      .join("\n"),
    `## Likely cause\n\n${i.Cause} (${i.Confidence} confidence)`,
    i.Evidence?.length && "## Evidence\n\n" + bullets(i.Evidence),
    "## Next step\n\n" + i.Action,
    `## Scope\n\nStation types: ${i.Types?.join(", ") || "—"}\n\nMeasurements: ${i.Metrics?.join(", ") || "—"}`,
    "## Timeline\n\n" + bullets(i.Timeline),
    moves.length &&
      "## Stream changes\n\n" +
        bullets(
          moves.map(
            (m) => `${iso(m.At)} · ${n(m.Count)} ${words[m.Event] || m.Event}`,
          ),
        ),
    `Observed from public endpoints by Pulse, an independent community monitor.\n${location.href}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function Detail({ i, d }: { i: Issue; d: View["d"] }) {
  const detail = useQuery({
    queryKey: ["incident", i.ID, i.Last],
    enabled: !published,
    queryFn: () =>
      get<{ Movements: Movement[]; Members: Member[] }>(
        "/api/incident?limit=12&id=" + encodeURIComponent(i.ID),
      ),
    retry: false,
  });
  const past = useQuery({
    queryKey: ["incidents", i.Origin],
    enabled: !published && !!i.Origin,
    queryFn: () =>
      get<Issue[]>(
        "/api/incidents?limit=50&origin=" + encodeURIComponent(i.Origin),
      ),
  });
  const moves = detail.data?.Movements || [];
  const others = (published ? d.Incidents || [] : past.data || []).filter(
    (x) => x.ID !== i.ID && x.Origin === i.Origin,
  );
  return (
    <Dialog title={i.Title} close={() => change({ id: "" })}>
      <p>
        {i.Status} · {i.Severity} · {n(i.Count)} affected
        {i.Peak && i.Peak > i.Count ? ` · peak ${n(i.Peak)}` : ""} ·{" "}
        {age((i.Closed || d.At) - i.First)}
      </p>
      <h3>
        {i.Cause} · {i.Confidence} confidence
      </h3>
      {!!i.Evidence?.length && (
        <ul>
          {i.Evidence.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <p>
        <b>Next step</b> · {i.Action}
      </p>
      <div className="tools">
        {i.Origin && !i.Closed && (published || moves.length > 0) && (
          <a className="btn" href={link("Measurements", { incident: i.ID })}>
            Affected streams <ArrowRight />
          </a>
        )}
        {i.Origin && (
          <>
            <a
              className="btn"
              href={link("Map", {
                origin: i.Origin,
                status: "Affected",
                at: published ? "" : String(i.First),
              })}
            >
              {published ? "Current map" : "Map at detection"}
            </a>
            <a className="btn" href={link("Providers", { origin: i.Origin })}>
              Provider
            </a>
          </>
        )}
        <button
          onClick={() => download("pulse-" + i.ID + ".md", report(i, moves))}
        >
          Save Markdown
        </button>
      </div>
      <p>
        {!!i.Onset && (
          <>
            Stopped around {date(i.Onset)}
            <br />
          </>
        )}
        First detected {date(i.First)}
        <br />
        Last observed {date(i.Last)}
        {!!i.Closed && (
          <>
            <br />
            Closed {date(i.Closed)}
          </>
        )}
      </p>
      <h3>Scope</h3>
      <p>{i.Types?.join(", ")}</p>
      <p>{i.Metrics?.join(", ")}</p>
      {!!moves.length && (
        <>
          <h3>Stream changes</h3>
          {moves.slice(0, 12).map((m) => (
            <p key={m.At + m.Event}>
              {date(m.At)} · {n(m.Count)} {words[m.Event] || m.Event}
            </p>
          ))}
          <details>
            <summary>Latest streams involved</summary>
            {detail.data!.Members.map((m) => (
              <p key={[m.At, m.Event, key(m), m.Metric, m.Period].join()}>
                <a href={link("Stations", { id: key(m) })}>{m.Code}</a> ·{" "}
                {m.Metric} · {m.Period}s · {words[m.Event] || m.Event}
              </p>
            ))}
          </details>
        </>
      )}
      <h3>Timeline</h3>
      {i.Timeline.map((t, j) => (
        <p key={j}>{t}</p>
      ))}
      {i.Origin && (
        <>
          <h3>Has this happened before?</h3>
          {others.length ? (
            others.slice(0, 8).map((x) => (
              <p key={x.ID}>
                <a href={link("Incidents", { id: x.ID })}>
                  {date(x.First)} · {x.Title}
                </a>{" "}
                · peak {n(x.Peak || x.Count)} ·{" "}
                {x.Closed ? "lasted " + age(x.Closed - x.First) : "still open"}
              </p>
            ))
          ) : (
            <p>
              {published
                ? "No other incident for this provider in the latest snapshot."
                : past.isPending
                  ? "Loading…"
                  : past.isError
                    ? "Incident history unavailable"
                    : "No other recorded incident for this provider."}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}

export function Incidents({ d, q, h }: View) {
  const all = d.Incidents || [],
    current = all.find((i) => i.ID === q.id);
  // Links can point at incidents older than the snapshot keeps.
  const stored = useQuery({
    queryKey: ["incident-only", q.id],
    enabled: !published && !!q.id && !current,
    retry: false,
    queryFn: () =>
      get<{ Incident: Issue }>(
        "/api/incident?limit=1&id=" + encodeURIComponent(q.id),
      ),
  });
  const i = current || (q.id ? stored.data?.Incident : undefined);
  const issues = all.filter(
    (i) =>
      (!i.Closed || i.Closed >= h.at(-1)!.At) &&
      (!q.status ||
        q.status === i.Status ||
        (q.status === "Open" && !i.Closed)) &&
      (!q.cause || i.Cause === q.cause) &&
      match(
        q.q,
        i.Title,
        i.ID,
        i.Origin,
        ...(i.Types || []),
        ...(i.Metrics || []),
      ),
  );
  return (
    <>
      <div className="tools">
        <SearchBox />
        <Filter
          name="status"
          title="All statuses"
          options={["Open", "Investigating", "Confirmed", "Recovered"]}
        />
        <Filter
          name="cause"
          title="All causes"
          options={[...new Set(all.map((i) => i.Cause))].sort()}
        />
      </div>
      <section>
        <Issues issues={issues} now={d.At} />
      </section>
      {q.id && !current && stored.isError && (
        <Panel title="Incident">
          <Empty>This incident is not in the retained history.</Empty>
        </Panel>
      )}
      {i && <Detail i={i} d={d} />}
    </>
  );
}
