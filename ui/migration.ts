// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
export type Finding = {
  name: string;
  model: string;
  kind: string;
  line: number;
  file: string;
  url?: string;
  snippet: string;
  confidence: string;
  status: string;
  removed: string;
  replacement: string;
  impact: string;
  reason?: string;
};
export type Report = {
  repo: string;
  files: number;
  skipped: number;
  revision: string;
  scanned: string;
  contract: string;
  archived?: boolean;
  routes: string[];
  findings: Finding[];
};
// Reports of one repository, newest first.
export type Project = { latest: Report; earlier: Report[] };

export type Scope = {
  when?: string;
  q?: string;
  confidence?: string;
  activity?: string;
  dependency?: string;
};

export function matches(r: Report, f: Finding, scope: Scope) {
  const term = scope.q?.trim().toLowerCase();
  return (
    (!scope.when || (f.removed || "undated") === scope.when) &&
    (!scope.activity || (scope.activity === "Archived") === !!r.archived) &&
    (!scope.confidence ||
      (scope.confidence === "High confidence") === (f.confidence === "high")) &&
    (!scope.dependency || f.name === scope.dependency) &&
    (!term ||
      [r.repo, f.name, f.model, f.file, f.replacement].some((x) =>
        x?.toLowerCase().includes(term),
      ))
  );
}

export function open(r: Report, scope: Scope = {}) {
  return r.findings.filter(
    (f) =>
      f.status === "open" && f.kind !== "unknown field" && matches(r, f, scope),
  );
}

// A month-only date covers its last day, even when a day in that month
// also appears in the contract.
export function deadline(when: string) {
  if (!when || when === "undated") return Infinity;
  const [y, m, d] = when.split("-").map(Number);
  return d ? Date.UTC(y, m - 1, d + 1) : Date.UTC(y, m, 1);
}

// "2026-12-31" becomes "31 December 2026" and "2027-05" "May 2027".
export function longDate(when: string) {
  const [y, m, d] = when.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d || 1)).toLocaleDateString("en-GB", {
    day: d ? "numeric" : undefined,
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// The new name in advice such as "Use GpsInfo" or "Read Tags and filter".
export const target = (advice: string) =>
  /\b(?:[Uu]se|[Rr]ead|and) ((?:[A-Z]|\/v1\/)[\w./{}]*\w)/.exec(
    advice || "",
  )?.[1] || "";

export function earliest(found: Finding[]) {
  return (
    found
      .map((f) => f.removed)
      .filter(Boolean)
      .sort((a, b) => deadline(a) - deadline(b))[0] || ""
  );
}

export function scopedProjects(projects: Project[], scope: Scope) {
  return projects
    .map(({ latest, earlier }) => ({
      latest: { ...latest, findings: open(latest, scope) },
      earlier,
    }))
    .filter((p) => p.latest.findings.length)
    .sort(
      ({ latest: a }, { latest: b }) =>
        Number(!!a.archived) - Number(!!b.archived) ||
        deadline(earliest(a.findings)) - deadline(earliest(b.findings)) ||
        b.findings.length - a.findings.length ||
        a.repo.localeCompare(b.repo),
    );
}

export type Migration = {
  key: string;
  model: string;
  removed: string;
  replacement: string;
  names: Set<string>;
  reports: Report[];
  count: number;
};

// A model can move multiple fields to the same successor (for example
// Latitude and Longitude). Keep distinct models, dates and advice separate.
export function migrations(reports: Report[]) {
  const groups = new Map<string, Migration>();
  for (const r of reports) {
    const byChange = new Map<string, Finding[]>();
    for (const f of r.findings) {
      const { model, removed, replacement, name } = f;
      const key = JSON.stringify([
        model,
        removed,
        replacement,
        model && replacement ? "" : name,
      ]);
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          model,
          removed,
          replacement,
          names: new Set(),
          reports: [],
          count: 0,
        };
        groups.set(key, group);
      }
      group.names.add(name);
      group.count++;
      let lines = byChange.get(key);
      if (!lines) {
        lines = [];
        byChange.set(key, lines);
        group.reports.push({ ...r, findings: lines });
      }
      lines.push(f);
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      deadline(a.removed) - deadline(b.removed) ||
      b.reports.length - a.reports.length ||
      b.count - a.count ||
      a.key.localeCompare(b.key),
  );
}

export const sourceURL = (f: Finding) =>
  f.url && /^https:\/\/github\.com\/[^\s<>]+$/.test(f.url) ? f.url : undefined;

const literal = (s: string) =>
  s.replace(/\s+/g, " ").replace(/[\\`*_[\]<>|~]/g, "\\$&");

export function checklist(reports: Report[]) {
  const lines = [
    "# Open Data Hub migration checklist",
    "",
    reports.length +
      " " +
      (reports.length === 1 ? "repository" : "repositories") +
      " · " +
      reports.reduce((n, r) => n + r.findings.length, 0) +
      " open findings",
    "",
    "These dates reflect planned changes. Confirm removal and verify each finding against the current source before editing.",
  ];
  for (const r of reports) {
    lines.push(
      "",
      "## " + literal(r.repo) + (r.archived ? " (archived)" : ""),
      "",
      [
        r.scanned && "Scan " + r.scanned.slice(0, 10),
        r.revision && "Revision " + r.revision,
        r.contract && "Contract " + r.contract,
      ]
        .filter(Boolean)
        .map(literal)
        .join(" · "),
    );
    for (const g of migrations([r])) {
      const names = [...g.names].map(literal).join(", ");
      lines.push(
        "",
        "- [ ] " +
          (g.model ? literal(g.model) + " · " : "") +
          names +
          " — " +
          (g.removed ? "after " + literal(g.removed) : "no announced date"),
        "  - " + literal(g.replacement || "Confirm the supported replacement."),
      );
      for (const f of g.reports[0].findings) {
        const label = literal(f.file) + " L" + f.line;
        const url = sourceURL(f);
        lines.push(
          "  - " +
            (url ? "[" + label + "](<" + url + ">)" : label) +
            " · " +
            literal(f.name) +
            " · " +
            literal(f.kind) +
            " · " +
            literal(f.confidence) +
            " confidence",
        );
      }
    }
    lines.push(
      "",
      "- [ ] Test with current data and with the deprecated fields or routes unavailable.",
      "- [ ] Run the scanner again and review any remaining findings.",
    );
  }
  return lines.join("\n") + "\n";
}
