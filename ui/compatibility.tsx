// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useQuery } from "@tanstack/react-query";
import { change, download, get, link, type View, published } from "./data";
import { Dialog, Empty, Filter, Panel, SearchBox, Table } from "./shared";

import {
  checklist,
  deadline,
  earliest,
  matches,
  migrations,
  open,
  scopedProjects,
  sourceURL,
  type Finding,
  type Project,
  type Report,
  type Migration,
} from "./migration";

export function useProjects() {
  return useQuery({
    queryKey: ["reports"],
    queryFn: async () => {
      const groups = new Map<string, Report[]>();
      for (const r of (await get<Report[]>("/api/compatibility")) || [])
        groups.set(r.repo, [...(groups.get(r.repo) || []), r]);
      return [...groups.values()].map((list): Project => {
        list.sort((a, b) => (b.scanned || "").localeCompare(a.scanned || ""));
        return { latest: list[0], earlier: list.slice(1) };
      });
    },
    staleTime: 300000,
    refetchInterval: published ? 600000 : false,
  });
}

// Repositories whose newest report still depends on a name.
export const consumers = (projects: Project[], name: string) =>
  projects.filter((p) => open(p.latest).some((f) => f.name === name));

// Dates such as 2027-05 mean the end of that month.
export function daysLeft(when: string) {
  return Math.ceil((deadline(when) - Date.now()) / 86400000);
}
function remaining(when: string) {
  const left = daysLeft(when);
  return left === 1
    ? "1 day left"
    : left > 0
      ? `${left} days left`
      : "Date passed";
}

// The next announced removal and how many projects still depend on it.
export function nextDeadline(projects: Project[]) {
  const when = projects
    .flatMap((p) => open(p.latest).map((f) => f.removed))
    .filter((r) => r && daysLeft(r) > 0)
    .sort((a, b) => deadline(a) - deadline(b))[0];
  return (
    when && {
      when,
      repos: projects.filter((p) =>
        open(p.latest).some((f) => f.removed === when),
      ).length,
    }
  );
}

function trend(p: Project, q: View["q"]) {
  if (!p.earlier.length) return "First report";
  const diff = p.latest.findings.length - open(p.earlier[0], q).length;
  return diff ? `${diff > 0 ? "+" : "−"}${Math.abs(diff)}` : "No change";
}

export function Compatibility({ q }: Pick<View, "q">) {
  const { data: projects, isError, isPending } = useProjects();
  if (!projects?.length)
    return (
      <Panel title="Repository compatibility">
        <Empty>
          {isPending
            ? "Loading…"
            : isError
              ? "Reports unreadable"
              : "No public reports configured"}
        </Empty>
        <Usage />
      </Panel>
    );

  const deadlines = new Map<string, { findings: number; repos: Set<string> }>();
  for (const p of projects) {
    for (const f of open(p.latest, { ...q, when: "" })) {
      const when = f.removed || "undated";
      const x = deadlines.get(when) || {
        findings: 0,
        repos: new Set<string>(),
      };
      x.findings++;
      x.repos.add(p.latest.repo);
      deadlines.set(when, x);
    }
  }
  const list = scopedProjects(projects, q);
  const reports = list.map((p) => p.latest);
  const groups = migrations(reports);
  const dependencies = new Map<
    string,
    { repos: Set<string>; found: Finding[] }
  >();
  for (const r of reports)
    for (const f of r.findings) {
      const item = dependencies.get(f.name) || {
        repos: new Set<string>(),
        found: [] as Finding[],
      };
      item.repos.add(r.repo);
      item.found.push(f);
      dependencies.set(f.name, item);
    }
  const count = reports.reduce((n, r) => n + r.findings.length, 0);
  const selected = projects.find((p) => p.latest.repo === q.repo);
  const group = groups.find((g) => g.key === q.migration);
  const byChange = q.group === "change";
  const filtered = q.q || q.when || q.confidence || q.activity || q.dependency;
  const href = (values: Record<string, string>) =>
    link("Compatibility", { ...q, page: "", ...values });
  return (
    <>
      <Panel
        title="Migration deadlines"
        action={
          <a href="https://github.com/noi-techpark/opendatahub-content-api/issues/578">
            Content API #578 ↗
          </a>
        }
      >
        <article className="checks">
          {[...deadlines]
            .sort(([a], [b]) => deadline(a) - deadline(b))
            .map(([when, x]) => (
              <a
                key={when}
                aria-current={when === q.when ? "true" : undefined}
                href={href({ when: when === q.when ? "" : when })}
              >
                <small>
                  {when === "undated"
                    ? "No announced date"
                    : when + " · " + remaining(when)}
                </small>
                <b>
                  {x.repos.size} {x.repos.size === 1 ? "project" : "projects"}
                </b>
                <small>
                  {x.findings} open {x.findings === 1 ? "finding" : "findings"}
                </small>
              </a>
            ))}
        </article>
        <p className="explain">
          {projects.length} repositories analysed · Latest scan{" "}
          {projects
            .map((p) => p.latest.scanned)
            .filter(Boolean)
            .sort()
            .at(-1)
            ?.slice(0, 10) || "unknown"}
          . Dates are planned changes. Verify removal with the API owner.
        </p>
      </Panel>
      <div className="tools migration-filters">
        <SearchBox placeholder="Repository, field, model or file" />
        <Filter
          name="activity"
          title="All repositories"
          options={["Active", "Archived"]}
        />
        <Filter
          name="confidence"
          title="All confidence levels"
          options={["High confidence", "Needs review"]}
        />
        {q.when && (
          <a className="btn" href={href({ when: "" })}>
            {q.when === "undated" ? "No announced date" : q.when} ×
          </a>
        )}
        {q.dependency && (
          <a className="btn" href={href({ dependency: "" })}>
            {q.dependency} ×
          </a>
        )}
        {filtered && (
          <a href={link("Compatibility", { group: q.group })}>Clear filters</a>
        )}
      </div>
      <div className="tools migration-actions">
        <div className="tabs">
          <a
            href={href({ group: "" })}
            aria-current={!byChange ? "true" : undefined}
          >
            By repository · {reports.length}
          </a>
          <a
            href={href({ group: "change" })}
            aria-current={byChange ? "true" : undefined}
          >
            By change · {groups.length}
          </a>
        </div>
        <small>
          {count} open {count === 1 ? "finding" : "findings"}
        </small>
        <ExportPlan reports={reports} />
        <button
          disabled={!count}
          onClick={() => download("compatibility.json", reports)}
        >
          Export JSON
        </button>
      </div>
      <section className="migrations">
        {byChange ? (
          <Table
            cols={[
              "Dependency",
              "Suggested change",
              "Repositories",
              "Findings",
              "Removed after",
            ]}
            rows={groups}
            render={(g) => (
              <>
                <td>
                  <a className="strong" href={href({ migration: g.key })}>
                    {[...g.names].sort().join(", ")}
                  </a>
                  <p>{g.model}</p>
                </td>
                <td className="advice">
                  {g.replacement || "Check the contract"}
                </td>
                <td data-label="Repositories">{g.reports.length}</td>
                <td data-label="Findings">{g.count}</td>
                <td data-label="Removed after">
                  {g.removed || "No announced date"}
                </td>
              </>
            )}
          />
        ) : (
          <Table
            cols={[
              "Repository",
              "Open findings",
              "Earliest removal",
              "Since last report",
            ]}
            rows={list}
            render={(p) => {
              const found = p.latest.findings;
              const when = earliest(found);
              return (
                <>
                  <td>
                    <a
                      className="strong"
                      href={link("Compatibility", {
                        ...q,
                        repo: p.latest.repo,
                      })}
                    >
                      {p.latest.repo.split("/").pop()}
                    </a>
                    {p.latest.archived && <p>Archived</p>}
                  </td>
                  <td data-label="Open findings">
                    {found.length}
                    <p>
                      {found.filter((f) => f.confidence === "high").length} high
                      confidence
                    </p>
                  </td>
                  <td data-label="Earliest removal">
                    {when || "No announced date"}
                    {when && <p>{remaining(when)}</p>}
                  </td>
                  <td data-label="Since last report">{trend(p, q)}</td>
                </>
              );
            }}
          />
        )}
      </section>
      {dependencies.size > 1 && (
        <Panel title="Most used deprecated dependencies">
          <Table
            pager="names"
            size={12}
            cols={[
              "Dependency",
              "Repositories",
              "Findings",
              "Earliest removal",
            ]}
            rows={[...dependencies].sort(
              ([, a], [, b]) =>
                b.repos.size - a.repos.size || b.found.length - a.found.length,
            )}
            render={([name, { repos, found }]) => (
              <>
                <td>
                  <a
                    className="strong"
                    href={href({ dependency: name, group: "", names: "" })}
                  >
                    {name}
                  </a>
                </td>
                <td>{repos.size}</td>
                <td>{found.length}</td>
                <td>{earliest(found) || "No announced date"}</td>
              </>
            )}
          />
        </Panel>
      )}
      <Panel
        title={published ? "About these reports" : "Scan a repository"}
        action={
          <button
            onClick={() =>
              download(
                "all-reports.json",
                projects.map((p) => p.latest),
              )
            }
          >
            All reports · JSON
          </button>
        }
      >
        <Usage />
      </Panel>
      {selected && <Detail project={selected} q={q} />}
      {group && <ChangeDetail group={group} />}
    </>
  );
}

function ExportPlan({ reports }: { reports: Report[] }) {
  return (
    <button
      disabled={!reports.length}
      onClick={() => download("migration-checklist.md", checklist(reports))}
    >
      Download checklist
    </button>
  );
}

function Usage() {
  if (published)
    return (
      <article>
        These reports cover public Open Data Hub components. Follow each file
        link to inspect the exact revision. Static analysis can miss dynamic
        access.
      </article>
    );
  return (
    <article>
      Analyse a repository from the project root
      <pre>node ui/scanner.mjs github:noi-techpark/webcomp-weather</pre>
      Review reports before serving them with PULSE_REPORT. They contain short
      source excerpts. Static analysis can miss dynamic access.
    </article>
  );
}

function Location({ f }: { f: Finding }) {
  const url = sourceURL(f);
  return url ? (
    <a href={url}>
      {f.file} L{f.line} ↗
    </a>
  ) : (
    <span>
      {f.file} L{f.line}
    </span>
  );
}

function Evidence({ report }: { report: Report }) {
  return (
    <>
      {report.findings.map((f, i) => (
        <div key={i}>
          <Location f={f} />{" "}
          <small>
            {f.name} · {f.kind} · {f.confidence} confidence
          </small>
          {f.snippet && <pre>{f.snippet}</pre>}
        </div>
      ))}
    </>
  );
}

function Advice({ group: g }: { group: Migration }) {
  return (
    <>
      <p>
        {g.model && g.model + " · "}
        {g.removed
          ? "Planned after " + g.removed + " · " + remaining(g.removed)
          : "No announced date"}
      </p>
      <p>{g.replacement || "Confirm the supported replacement."}</p>
    </>
  );
}

function ChangeDetail({ group: g }: { group: Migration }) {
  return (
    <Dialog
      title={[...g.names].sort().join(", ")}
      close={() => change({ migration: "" })}
    >
      <Advice group={g} />
      <ExportPlan reports={g.reports} />
      {g.reports.map((r) => (
        <section className="finding" key={r.repo}>
          <h3>{r.repo}</h3>
          <p>
            {r.scanned?.slice(0, 10)} · {r.revision?.slice(0, 10)}
            {r.archived && " · Archived"}
          </p>
          <Evidence report={r} />
        </section>
      ))}
    </Dialog>
  );
}

function Detail({ project, q }: { project: Project; q: View["q"] }) {
  const r = project.latest;
  const found = open(r, q);
  const report = { ...r, findings: found };
  const harmless = r.findings.filter(
    (f) =>
      ["handled", "unused", "reviewed"].includes(f.status) && matches(r, f, q),
  );
  return (
    <Dialog title={r.repo} close={() => change({ repo: "" })}>
      <p>
        {r.files} files analysed on {r.scanned?.slice(0, 10)}
        {r.revision && ` at ${r.revision.slice(0, 10)}`} · {found.length} open
        {harmless.length > 0 && ` · ${harmless.length} without effect`}
        {r.skipped > 0 && ` · ${r.skipped} skipped by size`}
      </p>
      {r.routes?.length > 0 && <p>Uses {r.routes.join(", ")}</p>}
      {found.length > 0 && <ExportPlan reports={[report]} />}
      {migrations([report]).map((g) => (
        <section key={g.key} className="finding">
          <h3>
            {[...g.names].sort().map((name, i) => (
              <span key={name}>
                {i > 0 && ", "}
                <a href={link("Deprecations", { q: name })}>{name}</a>
              </span>
            ))}
          </h3>
          <Advice group={g} />
          <Evidence report={g.reports[0]} />
        </section>
      ))}
      {!found.length && (
        <p>
          No matching open findings. Dynamic access and unrecognised calls can
          still break.
        </p>
      )}
      {harmless.length > 0 && (
        <details>
          <summary>{harmless.length} uses without effect</summary>
          {harmless.map((f) => (
            <p key={f.file + f.line + f.name}>
              <Location f={f} /> <b>{f.name}</b>{" "}
              {f.reason ||
                (f.status === "unused"
                  ? "Requested, but nothing reads it."
                  : "The code also reads the replacement.")}
            </p>
          ))}
        </details>
      )}
      {project.earlier.length > 0 && (
        <>
          <h3>Earlier reports</h3>
          {project.earlier.slice(0, 10).map((e) => (
            <p key={e.scanned}>
              {e.scanned?.slice(0, 10)} · {e.revision?.slice(0, 10)} ·{" "}
              {open(e, q).length} open
            </p>
          ))}
        </>
      )}
    </Dialog>
  );
}
