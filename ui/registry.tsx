// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { match, link, date, type View, type Notice, change } from "./data";
import { consumers, useProjects } from "./compatibility";
import { Dialog, Table, SearchBox, Panel, Empty } from "./shared";

const id = (r: Notice) => JSON.stringify([r.Type, r.Name, r.Source]);
export function Registry({ d, q }: View) {
  const { data: projects = [] } = useProjects(),
    reg = d.Registry;
  if (!reg?.Entries)
    return <Empty>Registry unavailable · {reg?.Warnings?.join(" ")}</Empty>;
  const deadlines = new Map<string, number>();
  for (const entry of reg.Entries) {
    const when = entry.RemovedAfter.slice(0, 10);
    if (when) deadlines.set(when, (deadlines.get(when) || 0) + 1);
  }
  const list = reg.Entries.filter(
    (r) =>
      (!q.when || r.RemovedAfter.slice(0, 10) === q.when) &&
      match(q.q, r.Type, r.Name, r.Description, r.RemovedAfter, r.Source),
  );
  const entry = list.find((r) => id(r) === q.id);
  const matches = entry && consumers(projects, entry.Name);
  const warnings =
    entry &&
    reg.Entries.filter(
      (r) =>
        r.Name === entry.Name &&
        r.Type === entry.Type &&
        r.RemovedAfter &&
        entry.RemovedAfter &&
        r.RemovedAfter !== entry.RemovedAfter,
    );
  return (
    <>
      <Panel
        title="Removal timeline"
        action={<a href={link("Deprecations")}>All records</a>}
      >
        <article className="checks">
          {[...deadlines].map(([when, count]) => (
            <a
              aria-current={when === q.when ? "true" : undefined}
              key={when}
              href={link("Deprecations", { when })}
            >
              <small>{when}</small>
              <b>{count} notices</b>
            </a>
          ))}
        </article>
        <p className="explain">
          Dates mark planned changes. Review each source for confirmation.
        </p>
      </Panel>
      <div className="tools">
        <SearchBox placeholder="Field, model or date" />
        <small>
          {list.length} source records · Checked {date(reg.Checked)}
        </small>
        <a className="btn" href="https://opendatahub.com/lifecycle-management/">
          Lifecycle ↗
        </a>
      </div>
      {reg.Warnings?.map((w) => (
        <p key={w}>{w}</p>
      ))}
      <section>
        <Table
          cols={["Dependency", "Model or route", "Planned removal", "Source"]}
          rows={list}
          render={(r) => (
            <>
              <td>
                <a
                  className="strong"
                  href={link("Deprecations", { ...q, id: id(r) })}
                >
                  {r.Name}
                </a>
              </td>
              <td>{r.Type}</td>
              <td>{r.RemovedAfter?.slice(0, 10) || "Unspecified"}</td>
              <td>
                <a href={r.Source}>
                  {r.Source.includes("Deprecated")
                    ? "Notices"
                    : r.Source.includes("docs.")
                      ? "Documentation"
                      : "OpenAPI"}{" "}
                  ↗
                </a>
              </td>
            </>
          )}
        />
      </section>
      {entry && (
        <Dialog title={entry.Name} close={() => change({ id: "" })}>
          <b>{entry.Type}</b>
          <p>
            {entry.Description ||
              "Deprecated in the published schema. Review consumers and check for a supported alternative."}
          </p>
          <p>
            Announced {entry.DeprecationDate?.slice(0, 10) || "—"} · Removed
            after {entry.RemovedAfter?.slice(0, 10) || "—"}
          </p>
          {!entry.Description.startsWith("Documented as removed") && (
            <p>Removal unconfirmed. Verify availability before migrating.</p>
          )}
          {warnings?.map((r) => (
            <p key={r.Source}>Conflicting date · {r.RemovedAfter}</p>
          ))}
          {entry.Name === "GpsPoints" && (
            <>
              <h3>Dictionary to array</h3>
              <p>
                Choose the matching Gpstype, then decide whether a default is
                acceptable. Handle missing coordinates explicitly.
              </p>
              <pre>
                {
                  "// Before\nconst point = data.GpsPoints?.[type]\n\n// After\nconst points = data.GpsInfo ?? []\nconst point = points.find(p => p.Gpstype === type)"
                }
              </pre>
            </>
          )}
          {entry.Name.includes("Weather/District") && (
            <a href="https://github.com/noi-techpark/opendatahub-content-api/issues/719">
              Municipality fallback and property differences ↗
            </a>
          )}
          {entry.RemovedAfter.startsWith("2026-12-31") && (
            <a href="https://github.com/noi-techpark/opendatahub-content-api/issues/718">
              Content API removal tracking ↗
            </a>
          )}
          {entry.Name === "/v1/Deprecated" && (
            <p>
              Migration docs deprecate this route. The live OpenAPI flag may be
              absent.
            </p>
          )}
          <p>
            {matches?.length ? (
              <a href={link("Compatibility", { dependency: entry.Name })}>
                Used by {matches.length} analysed{" "}
                {matches.length === 1 ? "repository" : "repositories"}
              </a>
            ) : (
              "No analysed repository depends on this"
            )}
          </p>
          <a href={entry.Source}>View source ↗</a> ·{" "}
          <a href="https://docs.opendatahub.com/use-data/content-api/deprecations/">
            Migration guide ↗
          </a>
        </Dialog>
      )}
    </>
  );
}
