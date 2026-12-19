// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import test from "node:test";
import assert from "node:assert/strict";
import {
  checklist,
  deadline,
  earliest,
  longDate,
  migrations,
  open,
  scopedProjects,
  target,
} from "./migration.ts";

const place = {
  name: "Latitude",
  model: "DistrictLinked",
  file: "src/place.js",
  line: 4,
  kind: "field access",
  removed: "2026-12-31",
  confidence: "high",
  replacement: "Use GpsInfo",
  status: "open",
  snippet: "private source text",
  url: "https://github.com/example/widget/blob/abc/src/place.js#L4",
};
const report = {
  repo: "example/widget",
  revision: "abc",
  scanned: "2026-12-18T00:00:00Z",
  contract: "2026-12-01",
  findings: [
    place,
    { ...place, name: "Longitude" },
    {
      ...place,
      name: "Shortname",
      removed: "2027-05",
      replacement: "Use Name",
      confidence: "medium",
    },
    { ...place, name: "Old", removed: "", confidence: "low" },
    { ...place, status: "handled" },
    { ...place, status: "reviewed" },
    { ...place, status: "unused" },
    { ...place, kind: "unknown field" },
  ],
};
const projects = [
  { latest: report, earlier: [report] },
  { latest: { ...report, repo: "example/old", archived: true }, earlier: [] },
];

test("deadline, dependency and text must match the same open finding", () => {
  const scope = { when: place.removed, activity: "Active" };
  assert.deepEqual(scopedProjects(projects, { ...scope, q: "shortname" }), []);
  const list = scopedProjects(projects, {
    ...scope,
    q: "districtLINKED",
    dependency: "Latitude",
  });
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].latest.findings, [place]);
  assert.equal(report.findings.length, 8);
  assert.equal(
    open(report, { q: "src/place.js", confidence: "High confidence" }).length,
    2,
  );
  assert.equal(
    open(report, { q: "example/widget", confidence: "Needs review" }).length,
    2,
  );
  assert.equal(open(report, { when: "undated" })[0].name, "Old");
  assert.equal(
    scopedProjects(projects, { activity: "Archived" })[0].latest.repo,
    "example/old",
  );
  assert.equal(open(report, { dependency: "Lat" }).length, 0);
});

test("changes combine sibling fields and count each repo once, even with multiple lines", () => {
  const [first, ...rest] = migrations(
    scopedProjects(projects, {}).map((p) => p.latest),
  );
  assert.equal(first.count, 4);
  assert.equal(first.reports.length, 2);
  assert.deepEqual([...first.names], ["Latitude", "Longitude"]);
  assert.deepEqual(
    rest.map((g) => g.removed),
    ["2027-05", ""],
  );
  assert.equal(
    migrations([
      {
        ...report,
        findings: [
          place,
          { ...place, model: "Other" },
          { ...place, replacement: "Use something else" },
          { ...place, removed: "" },
        ],
      },
    ]).length,
    4,
  );
  assert.equal(
    migrations([
      {
        ...report,
        findings: ["One", "Two"].map((name) => ({
          ...place,
          name,
          replacement: "",
        })),
      },
    ]).length,
    2,
  );
});

test("month precision sorts after individual days within the month", () => {
  assert.equal(deadline("2028-02"), Date.UTC(2028, 2, 1));
  assert.equal(
    earliest([{ removed: "2027-05" }, { removed: "2027-05-30" }]),
    "2027-05-30",
  );
});

test("a scoped checklist contains review steps and safe evidence without source snippets", () => {
  const list = scopedProjects(projects, {
    when: place.removed,
    activity: "Active",
  }).map((p) => p.latest);
  const md = checklist(list);
  assert.ok(md.includes(place.url));
  assert.match(md, /DistrictLinked · Latitude, Longitude/);
  assert.match(md, /Use GpsInfo/);
  assert.match(md, /Run the scanner again/);
  assert.doesNotMatch(md, /private source text|Shortname|example\/old|2027-05/);
  const unsafe = checklist([
    {
      ...report,
      findings: [{ ...place, file: "x\n# <tag>", url: "javascript:whatever" }],
    },
  ]);
  assert.doesNotMatch(unsafe, /javascript:|\n# <tag>/);
});

test("dates are written out, with or without a day", () => {
  assert.equal(longDate("2026-12-31"), "31 December 2026");
  assert.equal(longDate("2027-05"), "May 2027");
});

test("the new name is read from the advice", () => {
  assert.equal(target("Use GpsInfo"), "GpsInfo");
  assert.equal(target("Check the migration notes."), "");
  assert.equal(target(""), "");
});
