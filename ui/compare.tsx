import { useQuery } from "@tanstack/react-query";
import {
  type View,
  type Member,
  get,
  n,
  date,
  link,
  change,
  key,
} from "./data";
import { Panel, Table, Empty } from "./shared";
type Comparison = {
  From: number;
  To: number;
  Moves: Record<string, number>;
  Added: number;
  Removed: number;
  Unchecked: string[] | null;
  Examples: Member[];
  Providers: {
    Origin: string;
    Failed: number;
    Recovered: number;
    Added: number;
    Faded: number;
    Bad: [number, number];
  }[];
};
export function Compare({ d, h, q }: View) {
  const from = q.from || "",
    to = q.to || String(d.At);
  const { data, error, isFetching } = useQuery({
    queryKey: ["compare", from, to],
    enabled: !!from,
    staleTime: Infinity,
    queryFn: () =>
      get<Comparison>("/api/compare?" + new URLSearchParams({ from, to })),
  });
  const pick = (name: string, value: string, label: string) => (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => change({ [name]: e.target.value })}
    >
      <option value="">{label}</option>
      {h.map((s) => (
        <option key={s.At} value={s.At}>
          {date(s.At)}
        </option>
      ))}
    </select>
  );
  return (
    <Panel title="Compare two checks">
      <article>
        <div className="tools">
          {pick("from", from, "Before")} {pick("to", to, "After")}
          {h.length > 1 && (
            <button
              onClick={() =>
                change({ from: String(h.at(-1)!.At), to: String(d.At) })
              }
            >
              Whole range
            </button>
          )}
        </div>
        {data ? (
          <>
            {date(data.From)} to {date(data.To)} · {n(data.Added)} stations
            added · {n(data.Removed)} removed
            <p>
              {Object.entries(data.Moves)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 10)
                .map(([k, v]) => `${k}: ${n(v)}`)
                .join(" · ") || "No stream changed status."}
            </p>
            {!!data.Unchecked?.length && (
              <p>
                Left out because one side could not check them:{" "}
                {data.Unchecked.join(", ")}
              </p>
            )}
            {!!data.Examples.length && (
              <details>
                <summary>Newly affected streams</summary>
                {data.Examples.map((m) => (
                  <p key={key(m) + m.Metric + m.Period}>
                    <a href={link("Stations", { id: key(m) })}>{m.Code}</a> ·{" "}
                    {m.Origin} · {m.Metric} · {m.Event}
                  </p>
                ))}
              </details>
            )}
          </>
        ) : error ? (
          "These checks cannot be compared. Choose an earlier first check."
        ) : isFetching ? (
          "Comparing…"
        ) : h.length < 2 ? (
          "Comparison needs two retained checks."
        ) : (
          "Choose a first check to see what failed, recovered, appeared or disappeared."
        )}
      </article>
      {data &&
        (data.Providers.length ? (
          <Table
            pager="diff"
            size={12}
            cols={[
              "Provider",
              "Newly affected",
              "Recovered",
              "Stations added",
              "Stations removed",
              "Affected before → after",
            ]}
            rows={data.Providers}
            render={(p) => (
              <>
                <td>
                  <a
                    className="strong"
                    href={link("Providers", { origin: p.Origin })}
                  >
                    {p.Origin}
                  </a>
                </td>
                <td>{n(p.Failed)}</td>
                <td>{n(p.Recovered)}</td>
                <td>{n(p.Added)}</td>
                <td>{n(p.Faded)}</td>
                <td>
                  {n(p.Bad[0])} → {n(p.Bad[1])}
                </td>
              </>
            )}
          />
        ) : (
          <Empty>No provider changed between these checks.</Empty>
        ))}
    </Panel>
  );
}
