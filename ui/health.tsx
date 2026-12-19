import { useQuery } from "@tanstack/react-query";
import {
  type View,
  type Gap,
  type Monitor,
  link,
  n,
  date,
  age,
  get,
} from "./data";
import { Panel, Table, Label, Empty } from "./shared";
function Outages({ list }: { list: Gap[] }) {
  return (
    <Table
      pager="gap"
      size={8}
      cols={["From", "To", "Duration", "Failed attempts", "Reason"]}
      rows={list}
      render={(g) => (
        <>
          <td>{date(g.From)}</td>
          <td>{g.To ? date(g.To) : "Ongoing"}</td>
          <td>{age((g.To || Date.now() / 1000) - g.From)}</td>
          <td>{g.Attempts}</td>
          <td style={{ whiteSpace: "normal" }}>{g.Cause}</td>
        </>
      )}
    />
  );
}
export function Health({ d, q }: View) {
  const range = q.range || localStorage.range || "7";
  const { data, isError } = useQuery({
    queryKey: ["monitor", range, d.At],
    queryFn: () => get<Monitor>("/api/monitor?days=" + range),
    refetchInterval: 300000,
  });
  return (
    <>
      {isError && <p>Probe history unavailable. Showing the last sample.</p>}
      {d.Probes?.map((x) => {
        const a = data?.APIs?.find((a) => a.Name === x.Name);
        const high = Math.max(1, ...(a?.Series.map((s) => s.Millis) || []));
        return (
          <Panel
            key={x.Name}
            title={x.Name + " API"}
            action={<a href={x.URL}>Sample request ↗</a>}
          >
            <article>
              <Label s={x.Problem || "Healthy"} /> HTTP {x.Code || "—"} ·{" "}
              {x.Millis} ms · {n(x.Bytes)} bytes · {x.ContentType} ·{" "}
              {x.Valid ? "Valid JSON" : "Invalid JSON"}
              <p>
                Last usable {date(x.LastOK)} · {x.Failures} consecutive failures
              </p>
              {a ? (
                <p>
                  {((100 * a.Usable) / a.Checks).toFixed(2)}% usable over{" "}
                  {n(a.Checks)} samples · {n(a.Online)} answered HTTP 200 ·{" "}
                  {a.Timeout} timeouts · median {a.P50} ms · 95th percentile{" "}
                  {a.P95} ms
                </p>
              ) : (
                <p>No probe history in this range yet.</p>
              )}
              {x.Shape && <p>Sample schema · {x.Shape}</p>}
              {x.Change && <p>Structure changed · {x.Change}</p>}
            </article>
            {a && a.Series.length > 5 && (
              <>
                <div className="trend">
                  {a.Series.map((s) => (
                    <span
                      key={s.At}
                      className={s.Problem ? "failed" : ""}
                      title={
                        date(s.At) + " · " + (s.Problem || s.Millis + " ms")
                      }
                      style={{
                        height: s.Problem
                          ? "100%"
                          : Math.max(3, (100 * s.Millis) / high) + "%",
                      }}
                    />
                  ))}
                </div>
                <footer>
                  Slowest response per interval, up to {n(high)} ms. Red bars
                  were unusable.
                </footer>
              </>
            )}
            {!!a?.Outages.length && <Outages list={a.Outages} />}
          </Panel>
        );
      }) || <Empty>No probes recorded in this snapshot.</Empty>}
      <Panel title="Pulse itself">
        <article>
          {data
            ? `${n(data.Runs)} collection attempts in this range · ${n(data.Failed)} failed. During a gap Pulse cannot tell whether providers were reporting.`
            : "Loading…"}
        </article>
        {data?.Gaps?.length ? (
          <Outages list={data.Gaps} />
        ) : (
          <Empty>No monitoring gaps recorded.</Empty>
        )}
      </Panel>
    </>
  );
}
export function Source({ d, q }: View) {
  const x = d.Feeds?.find((x) => x.Origin === q.origin);
  return x ? (
    <Panel
      title="Upstream comparison"
      action={x.URL && <a href={x.URL}>Source feed ↗</a>}
    >
      <article>
        {x.Problem || (
          <>
            {n(x.Listed)} identifiers in feed ·{" "}
            <a href={link("Stations", { origin: x.Origin, feed: "Absent" })}>
              {n(x.Absent)} absent from feed
            </a>{" "}
            ·{" "}
            {d.Errors?.length
              ? "Reverse comparison unavailable"
              : n(x.Extra) + " absent from active inventory"}
            <p>{x.Examples?.join(", ")}</p>Absence may indicate upstream removal
            or changed identifiers.
          </>
        )}
      </article>
    </Panel>
  ) : null;
}
