// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, RefreshCw } from "lucide-react";
import { age, date, get, link, published } from "./data";

export type Problem = {
  Kind: string;
  Title: string;
  Where: string;
  Fixable: boolean;
  Confidence: string;
  Deadline?: string;
  Count: number;
  Score: number;
  Evidence: string[] | null;
  Fix: string;
  Examples: { Name: string; URL?: string; Note?: string }[] | null;
  Report: string;
};
export type Known = {
  Title: string;
  URL: string;
  State: string;
  Pull: boolean;
};
export type Opinion = {
  Verdict: string;
  Summary: string;
  Cause: string;
  Steps: string[] | null;
  Effort: string;
  Changes?:
    { Place: string; URL: string; Before: string; After: string }[] | null;
  At: number;
  Cost: number;
};
export type Row = {
  ID: string;
  First: number;
  Last: number;
  Closed: number;
  State: string;
  Note: string;
  Body: Problem;
  Known?: Known[];
  KnownAt: number;
  Opinion?: Opinion;
};
type Answer = {
  Question?: string;
  Headline?: string;
  Text?: string;
  Points: string[] | null;
  Sources:
    | { Ref: string; Title: string; View: string; Param: string; ID: string }[]
    | null;
  At: number;
  Cost: number;
};
export type Worklist = {
  Issues: Row[];
  Checked: number;
  Checking: boolean;
  AI: {
    Enabled: boolean;
    Spent: number;
    Limit: number;
    TotalSpent: number;
    TotalLimit: number;
  };
  Brief?: Answer | null;
};

// The list exists only on private addresses. Elsewhere the server hides it.
export function useWorklist(enabled = true) {
  return useQuery({
    queryKey: ["issues"],
    queryFn: () => get<Worklist>("/api/issues"),
    enabled,
    refetchInterval: (x) =>
      published ? 300000 : x.state.data?.Checking ? 5000 : 60000,
  });
}

export async function post<T>(path: string, body: unknown): Promise<T> {
  if (published) throw Error("Read-only dashboard");
  const r = await fetch("/api/issues/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error((await r.text()).trim() || "Request failed");
  return r.json();
}

// Citations such as [I1] become numbered links to the record itself.
function Cited({ text, a }: { text: string; a: Answer }) {
  return text.split(/(\s?\[[A-Z]\d+\])/).map((part, i) => {
    const ref = /\[([A-Z]\d+)\]/.exec(part)?.[1];
    const at = (a.Sources || []).findIndex((s) => s.Ref === ref);
    if (!ref || at < 0) return part;
    const s = a.Sources![at];
    return (
      <a
        key={i}
        className="cite"
        title={s.Title}
        aria-label={"Source " + s.Title}
        href={link(s.View, { [s.Param]: s.ID })}
      >
        {at + 1}
      </a>
    );
  });
}

export function Reply({ a }: { a: Answer }) {
  return (
    <div className="reply">
      {a.Headline && <h3>{a.Headline}</h3>}
      {a.Text && (
        <p>
          <Cited text={a.Text} a={a} />
        </p>
      )}
      {!!a.Points?.length && (
        <ul>
          {a.Points.map((x) => (
            <li key={x}>
              <Cited text={x} a={a} />
            </li>
          ))}
        </ul>
      )}
      {!!a.Sources?.length && (
        <ol className="sources">
          {a.Sources.map((s) => (
            <li key={s.Ref}>
              <a href={link(s.View, { [s.Param]: s.ID })}>{s.Title}</a>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const starters = [
  "What should I fix this week?",
  "Which problems has nobody reported yet?",
  "Which fix is the smallest?",
];

export function Ask({ first = "" }: { first?: string }) {
  const client = useQueryClient();
  const [question, setQuestion] = useState(first);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const ask = async (text: string) => {
    setQuestion(text);
    setBusy(true);
    setProblem("");
    try {
      setAnswer(await post<Answer>("ask", { Question: text }));
    } catch (e) {
      setAnswer(undefined);
      setProblem((e as Error).message);
    }
    setBusy(false);
    client.invalidateQueries({ queryKey: ["issues"] });
  };
  return (
    <>
      <form
        className="ask"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (question.trim().length > 2 && !busy) ask(question);
        }}
      >
        <input
          id="ask"
          aria-label="Ask about your issues and incidents"
          placeholder="Ask about your issues and incidents"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button
          className="primary"
          disabled={busy || question.trim().length < 3}
        >
          {busy ? "Reading…" : "Ask"}
        </button>
      </form>
      {!answer && !busy && !problem && (
        <div className="starters">
          {starters.map((s) => (
            <button key={s} onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite">
        {problem && <p>{problem}</p>}
        {answer && !busy && <Reply a={answer} />}
      </div>
    </>
  );
}

export function Assistant({ list }: { list: Worklist }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const { AI, Brief } = list;
  if (published)
    return Brief ? (
      <section className="assistant">
        <h2>Saved AI briefing</h2>
        <small>
          {date(Brief.At)} · Generated by DeepSeek. Verify against the linked
          records.
        </small>
        <Reply a={Brief} />
      </section>
    ) : null;
  if (!AI.Enabled)
    return (
      <section className="assistant">
        <h2>Assistant</h2>
        <p>
          Add DEEPSEEK_API_KEY to the server settings to get a daily briefing
          and ask questions about your issues.
        </p>
      </section>
    );
  const write = async () => {
    setBusy(true);
    setProblem("");
    try {
      await post("brief", {});
    } catch (e) {
      setProblem((e as Error).message);
    }
    await client.invalidateQueries({ queryKey: ["issues"] });
    setBusy(false);
  };
  return (
    <section className="assistant">
      <header>
        <h2>Briefing</h2>
        <button className="quiet" disabled={busy} onClick={write}>
          <RefreshCw className={busy ? "spinning" : ""} />
          {busy
            ? "Writing…"
            : Brief
              ? "Update, " + age(Date.now() / 1000 - Brief.At) + " old"
              : "Write it now"}
        </button>
      </header>
      {Brief ? (
        <Reply a={Brief} />
      ) : (
        <p>A short summary is written after each daily check.</p>
      )}
      {problem && <p role="status">{problem}</p>}
      <Ask />
      <small>
        Written by DeepSeek from Pulse records. Check it before acting. $
        {AI.Spent.toFixed(3)} of ${AI.Limit.toFixed(2)} used this month.{" "}
        {AI.TotalLimit != null && (
          <>
            ${AI.TotalSpent.toFixed(4)} of ${AI.TotalLimit.toFixed(2)} used in
            total.
          </>
        )}
      </small>
    </section>
  );
}

export const More = ({ to, children }: { to: string; children: string }) => (
  <a href={to}>
    {children} <ArrowRight />
  </a>
);
