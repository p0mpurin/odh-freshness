import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  type View,
  age,
  change,
  date,
  link,
  match,
  n,
  published,
} from "./data";
import { Dialog, Empty, Filter, SearchBox, Table } from "./shared";
import {
  Assistant,
  post,
  useWorklist,
  type Problem,
  type Row,
  type Worklist as List,
} from "./assistant";
import { daysLeft } from "./compatibility";

const states = ["New", "Working", "Reported", "Ignored"];
const verdicts: Record<string, string> = {
  real: "Looks real",
  unclear: "Not certain",
  "false alarm": "Possible false alarm",
};
const state = (x: Row) => (x.Closed ? "Solved" : x.State);
const priority = (p: Problem) =>
  p.Score >= 65 ? "High" : p.Score >= 45 ? "Medium" : "Low";

// Open issues nobody has started, the most useful first.
export const todo = (list: Row[]) =>
  list
    .filter((x) => !x.Closed && x.State === "New")
    .sort((a, b) => b.Body.Score - a.Body.Score || b.Body.Count - a.Body.Count);

// Why an issue ranks where it does, in the reader's words.
export const reasons = (x: Row) =>
  [
    x.Body.Fixable ? "You can fix it in public code" : "Report it to the owner",
    n(x.Body.Count) + (x.Body.Kind === "Code" ? " places" : " affected"),
    x.KnownAt && !x.Known?.length && "not reported on GitHub",
  ].filter((r): r is string => !!r);

export function Due({ p }: { p: Problem }) {
  const left = p.Deadline ? daysLeft(p.Deadline) : 0;
  return p.Deadline ? (
    <span className={"due-in" + (left < 45 ? " soon" : "")}>
      <b>{Math.max(0, left)}</b> days
    </span>
  ) : (
    <span className="due-in">{priority(p)}</span>
  );
}

const github = (url?: string) => url?.startsWith("https://github.com/");

// The draft holds only what was measured. Opinions stay out of it.
function draft(p: Problem) {
  const bullets = (a: string[]) => a.map((x) => "- " + x).join("\n");
  const examples = (p.Examples || []).filter((e) => !e.URL?.startsWith("#"));
  return [
    "### What I found",
    bullets(p.Evidence || []),
    examples.length && "### Examples",
    examples.length &&
      bullets(
        examples
          .slice(0, 8)
          .map(
            (e) =>
              (e.URL ? `[${e.Name.replace(/[[\]]/g, "")}](${e.URL})` : e.Name) +
              (e.Note ? " `" + e.Note.replaceAll("`", "'").trim() + "`" : ""),
          ),
      ),
    p.Fix && "### Suggested fix",
    p.Fix && bullets(p.Fix.split("\n")),
    `Checked against public data on ${new Date().toISOString().slice(0, 10)}.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function Worklist({ q }: View) {
  const list = useWorklist();
  const client = useQueryClient();
  const [problem, setProblem] = useState("");
  const data = list.data;
  if (!data)
    return (
      <Empty>
        {list.isError ? "The issue list is unavailable." : "Loading issues…"}
      </Empty>
    );
  const open = data.Issues.filter((x) => state(x) !== "Solved");
  const tabs: [string, string, Row[]][] = [
    [
      "",
      published ? "Open" : "To review",
      open.filter((x) => x.State === "New"),
    ],
    [
      "fix",
      published ? "Code fixes" : "You can fix",
      open.filter((x) => x.State === "New" && x.Body.Fixable),
    ],
    [
      "active",
      "In progress",
      open.filter((x) => ["Working", "Reported"].includes(x.State)),
    ],
    ["solved", "Solved", data.Issues.filter((x) => x.Closed)],
    ["ignored", "Ignored", open.filter((x) => x.State === "Ignored")],
  ];
  const [, , tab] = tabs.find(([id]) => id === (q.tab || "")) || tabs[0];
  const rows = tab
    .filter(
      (x) =>
        match(q.q, x.Body.Title, x.Body.Where) &&
        (!q.kind || x.Body.Kind === q.kind),
    )
    .sort((a, b) => b.Body.Score - a.Body.Score || b.Body.Count - a.Body.Count);
  const selected = data.Issues.find((x) => x.ID === q.id);
  return (
    <>
      <div className="tabs">
        {tabs
          .filter(([id]) => !published || !["active", "ignored"].includes(id))
          .map(([id, name, x]) => (
            <a
              key={id}
              aria-current={id === (q.tab || "") ? "true" : undefined}
              href={link("Issues", { tab: id })}
            >
              {name} <b>{x.length}</b>
            </a>
          ))}
      </div>
      <div className="tools">
        <SearchBox placeholder="Component, dataset or provider" />
        <Filter
          name="kind"
          title="All types"
          options={["Code", "Data", "Feed", "Service"]}
        />
        <small>
          {data.Checking
            ? "Checking now…"
            : data.Checked
              ? "Checked " + age(Date.now() / 1000 - data.Checked) + " ago"
              : "Not checked yet"}
        </small>
        {!published && (
          <button
            disabled={data.Checking}
            onClick={() =>
              post("check", {})
                .then(() => setProblem("Check requested"))
                .catch((e) => setProblem(e.message))
                .finally(() =>
                  setTimeout(
                    () => client.invalidateQueries({ queryKey: ["issues"] }),
                    1000,
                  ),
                )
            }
          >
            Check again
          </button>
        )}
      </div>
      {problem && <p role="status">{problem}</p>}
      <section>
        <Table
          cols={["Earliest due", "Issue", "Total affected", "On GitHub"]}
          rows={rows}
          render={(x) => (
            <>
              <td>
                <Due p={x.Body} />
              </td>
              <td>
                <a className="strong" href={link("Issues", { ...q, id: x.ID })}>
                  {x.Body.Title}
                </a>
                <small>
                  {x.Body.Kind} · {x.Body.Fixable ? "you can fix it" : "report"}
                  {x.Opinion && " · AI reviewed"}
                </small>
              </td>
              <td>{n(x.Body.Count)}</td>
              <td>
                {!x.KnownAt
                  ? "Not searched"
                  : x.Known?.length
                    ? x.Known.length + " possible"
                    : "None found"}
              </td>
            </>
          )}
        />
      </section>
      <Assistant list={data} />
      {!published && <p>This page is private. Nothing is posted for you.</p>}
      {selected && <Detail key={selected.ID} x={selected} ai={data.AI} />}
    </>
  );
}

function Detail({ x, ai }: { x: Row; ai: List["AI"] }) {
  const client = useQueryClient();
  const p = x.Body;
  const [note, setNote] = useState(x.Note);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const act = async (f: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage("");
    try {
      await f();
      setMessage(done);
    } catch (e) {
      setMessage((e as Error).message);
    }
    await client.invalidateQueries({ queryKey: ["issues"] });
    setBusy(false);
  };
  const mark = (State: string) =>
    act(() => post("mark", { ID: x.ID, State, Note: note }), "Saved");
  const text = draft(p);
  return (
    <Dialog title={p.Title} close={() => change({ id: "" })}>
      <p>
        {p.Where} · {p.Confidence} confidence · first seen {date(x.First)}
        {x.Closed > 0 && ` · solved ${date(x.Closed)}`}
      </p>
      {published && p.Kind === "Code" && (
        <a className="btn" href={link("Compatibility", { repo: p.Where })}>
          Inspect migration findings
        </a>
      )}
      {!published && (
        <div className="tabs" role="group" aria-label="Your progress">
          {states.map((s) => (
            <button
              key={s}
              disabled={busy}
              aria-pressed={s === x.State}
              onClick={() => mark(s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {(!published || x.Opinion) && (
        <section className="assistant">
          <header>
            <h2>
              {x.Opinion ? verdicts[x.Opinion.Verdict] || "Review" : "Review"}
            </h2>
            {x.Opinion && <small>{x.Opinion.Effort} effort</small>}
          </header>
          {x.Opinion && (
            <>
              <p>{x.Opinion.Summary}</p>
              <p>{x.Opinion.Cause}</p>
              <ul>
                {(x.Opinion.Steps || []).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
              {x.Opinion.Changes?.map((c) => (
                <figure key={c.Place}>
                  <figcaption>
                    <a href={c.URL}>{c.Place} ↗</a>
                    <button
                      className="quiet"
                      onClick={() =>
                        navigator.clipboard.writeText(c.After).then(
                          () => setMessage("New line copied"),
                          () => setMessage("Copying is blocked by the browser"),
                        )
                      }
                    >
                      Copy new line
                    </button>
                  </figcaption>
                  <pre className="diff">
                    <del>{c.Before}</del>
                    <ins>{c.After}</ins>
                  </pre>
                </figure>
              ))}
            </>
          )}
          {published ? (
            <small>
              Saved AI review · {date(x.Opinion!.At)} · DeepSeek suggestions are
              unverified.
            </small>
          ) : ai.Enabled ? (
            <button
              className={x.Opinion ? "" : "primary"}
              disabled={busy}
              onClick={() =>
                act(() => post("analyze", { ID: x.ID }), "Review saved")
              }
            >
              {busy
                ? "Working…"
                : x.Opinion
                  ? "Review again"
                  : p.Kind === "Code"
                    ? "Review and draft the fix"
                    : "Review this issue"}
            </button>
          ) : (
            <p>Set DEEPSEEK_API_KEY to enable reviews.</p>
          )}
          {!published && (
            <small>
              Suggestions by DeepSeek, not tested. ${ai.Spent.toFixed(3)} of $
              {ai.Limit.toFixed(2)} used this month.
              {ai.TotalLimit != null && (
                <>
                  ${ai.TotalSpent.toFixed(4)} of ${ai.TotalLimit.toFixed(2)}{" "}
                  used in total.
                </>
              )}
            </small>
          )}
        </section>
      )}
      <h3>Evidence</h3>
      <ul>
        {(p.Evidence || []).map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
      <h3>{p.Fixable ? "How to fix it" : "What to suggest"}</h3>
      <ul>
        {p.Fix.split("\n").map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
      {!!p.Examples?.length && <h3>Examples</h3>}
      {(p.Examples || []).map((e, i) => (
        <div key={i} className="finding">
          {e.URL && /^(https:\/\/|#)/.test(e.URL) ? (
            <a href={e.URL}>
              {e.Name}
              {e.URL.startsWith("#") ? "" : " ↗"}
            </a>
          ) : (
            e.Name
          )}
          {e.Note && <pre>{e.Note}</pre>}
        </div>
      ))}
      <h3>Already on GitHub?</h3>
      {!x.KnownAt ? (
        <p>Not searched yet.</p>
      ) : x.Known?.length ? (
        <>
          <p>These matched a keyword search and may be about something else.</p>
          <ul>
            {x.Known.filter((k) => github(k.URL)).map((k) => (
              <li key={k.URL}>
                <a href={k.URL}>{k.Title} ↗</a>{" "}
                <small>
                  {k.Pull ? "Pull request" : "Issue"} · {k.State}
                </small>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>No matching issue or pull request found on {date(x.KnownAt)}.</p>
      )}
      {!published && (
        <>
          <h3>Private note</h3>
          <textarea
            className="note"
            aria-label="Private note"
            placeholder="Private note, for example a pull request link"
            maxLength={4000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </>
      )}
      <p className="tools">
        {!published && (
          <button
            disabled={busy || note === x.Note}
            onClick={() => mark(x.State)}
          >
            Save note
          </button>
        )}
        <button
          onClick={() =>
            navigator.clipboard.writeText("# " + p.Title + "\n\n" + text).then(
              () => setMessage("Report copied"),
              () => setMessage("Copying is blocked by the browser"),
            )
          }
        >
          Copy report
        </button>
        {!published && (
          <a
            href={`https://github.com/${p.Report}/issues/new?${new URLSearchParams({ title: p.Title, body: text.slice(0, 5000) })}`}
          >
            Review on GitHub ↗
          </a>
        )}
      </p>
      {message && <p role="status">{message}</p>}
    </Dialog>
  );
}
