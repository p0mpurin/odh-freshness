// SPDX-FileCopyrightText: 2026 The odh-freshness contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { n } from "./data";
import { grow, loadWood, paintTree, type Colour, type Wood } from "./specimen";

// One clump of leaves stands for one real record.
export type Tone = "ok" | "later" | "urgent" | "none";
export type Leaf = {
  id: string;
  name: string;
  size: number;
  tone: Tone;
  // Whether it has a problem under any filter. This decides its place.
  troubled: boolean;
  count: number;
  note: string;
  href: string;
};

// The last number lets leaves fall.
const tones: Record<Tone, Colour> = {
  ok: [0.34, 0.78, 0.27, 0],
  later: [1, 0.7, 0.14, 0],
  urgent: [1, 0.38, 0.09, 1],
  none: [0.46, 0.52, 0.48, 0],
};
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Tree({
  leaves,
  named,
  heads,
  title,
  inset,
  facts,
  legend,
  children,
}: {
  leaves: Leaf[];
  // Records that get a line and a name, in order of importance.
  named: string[];
  // Column headings of that list.
  heads: [string, string];
  title: ReactNode;
  inset?: ReactNode;
  facts: string[];
  legend: [Tone, string][];
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    lines = useRef<SVGSVGElement>(null),
    tip = useRef<HTMLAnchorElement>(null);
  const [hot, setHot] = useState(-1);
  const [flat, setFlat] = useState(false);
  const [wood, setWood] = useState<Wood>();
  useEffect(() => {
    loadWood().then(setWood, (e) => {
      console.warn(e);
      setFlat(true);
    });
  }, []);

  // The shape depends only on the records, so filters never move the leaves.
  const list = useMemo(
    () => leaves.toSorted((a, b) => a.id.localeCompare(b.id)),
    [leaves],
  );
  const shape = list.map((x) => x.id + x.size + x.troubled).join();
  const crown = useMemo(
    () =>
      wood &&
      grow(
        wood,
        list.map((x) => x.size),
        list.map((x) => x.troubled),
        matchMedia("(max-width: 780px)").matches ? 0.6 : 1,
      ),
    [shape, wood],
  );
  // Callouts run from the top of the tree down, so that lines do not cross.
  const height = new Map(
    list.map((x, i) => [x.id, crown?.sprays[i].at[1] ?? 0]),
  );
  const calls = named
    .flatMap((id) => list.filter((x) => x.id === id))
    .toSorted((a, b) => height.get(b.id)! - height.get(a.id)!);
  const colours = list.map((x) => x.tone).join();

  const state = useRef({
    list,
    calls,
    hot: -1,
    repaint: () => {},
    redraw: () => {},
  });
  state.current.list = list;
  state.current.calls = calls;

  useEffect(() => {
    if (!wood || !crown) return;
    const art = paintTree(canvas.current!, wood, crown);
    if (!art) {
      setFlat(true);
      return;
    }
    const quiet = still();
    let frame = 0,
      began = 0,
      changed = -10,
      visible = true,
      look = 0,
      wanted = 0,
      drawn = 0,
      angle = 0;
    art.colours(state.current.list.map((x) => tones[x.tone]));
    const draw = (t: number) => {
      const age = quiet ? 99 : t - began;
      look += (wanted - look) * 0.06;
      angle = quiet ? 0 : Math.sin(t * 0.17) * 0.16 + look * 0.66;
      // On arrival a scan line rises and reveals the tree.
      const first = Math.min(1, age / 2.8);
      art.draw({
        angle,
        time: quiet ? 0 : t,
        blend: quiet ? 1 : Math.min(1, Math.max(0, (t - changed) / 0.9)),
        scan: first < 1 ? -0.7 + first * 4.3 : 99,
        hot: state.current.hot,
      });
      const area = box.current!.getBoundingClientRect();
      const paths = lines.current!.children;
      state.current.calls.forEach((x, i) => {
        const label = box.current!.querySelector<HTMLElement>(
          `[data-call="${i}"]`,
        );
        const path = paths[i];
        if (!label || !path) return;
        const p = art.spot(state.current.list.indexOf(x), angle);
        const l = label.getBoundingClientRect();
        const x1 = l.left - area.left - 6,
          y1 = l.top - area.top + l.height / 2;
        path.setAttribute(
          "d",
          `M${x1.toFixed(1)},${y1.toFixed(1)}h-18L${p.x.toFixed(1)},${p.y.toFixed(1)}m-5,-5h2m6,0h2m0,8v2m-8,0h-2`,
        );
      });
      if (state.current.hot >= 0 && tip.current) {
        const p = art.spot(state.current.hot, angle);
        tip.current.style.transform = `translate(${Math.min(p.x + 14, area.width - 230).toFixed(0)}px, ${(p.y - 22).toFixed(0)}px)`;
      }
    };
    const loop = (ms: number) => {
      frame = visible && !quiet ? requestAnimationFrame(loop) : 0;
      // Slow movement needs no more than 60 pictures a second.
      if (ms - drawn < 15) return;
      drawn = ms;
      const t = ms / 1000;
      if (!began) began = t;
      draw(t);
    };
    const start = () => {
      if (quiet) draw(0);
      else if (!frame && visible) frame = requestAnimationFrame(loop);
    };
    state.current.redraw = () => {
      if (quiet) draw(0);
    };
    state.current.repaint = () => {
      art.colours(state.current.list.map((x) => tones[x.tone]));
      changed = performance.now() / 1000;
      start();
    };
    const fit = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas.current!;
      // Same steps as in the stylesheet.
      const wide = matchMedia("(min-width: 1381px)").matches,
        middle = !wide && matchMedia("(min-width: 901px)").matches;
      art.size(
        w,
        h,
        wide ? 0.08 : middle ? 340 / w : 0,
        wide || middle ? -0.05 : 0,
        Math.min(2.95, (wide ? 2.3 * w : middle ? 4.2 * (w - 340) : 3 * w) / h),
      );
      if (quiet) draw(0);
    });
    fit.observe(canvas.current!);
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });
    seen.observe(canvas.current!);
    const el = canvas.current!;
    const nearest = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left,
        y = e.clientY - r.top;
      let best = -1,
        score = Infinity;
      state.current.list.forEach((_, i) => {
        const p = art.spot(i, angle);
        const far = Math.hypot(p.x - x, p.y - y) / Math.max(14, p.r * 1.5);
        if (far < 1 && far + p.near < score) {
          score = far + p.near;
          best = i;
        }
      });
      return best;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      wanted = (e.clientX - r.left) / r.width - 0.5;
      const i = nearest(e);
      el.style.cursor = i >= 0 ? "pointer" : "";
      if (i !== state.current.hot) setHot((state.current.hot = i));
    };
    const leave = (e: PointerEvent) => {
      wanted = 0;
      // A name under the pointer has already chosen its leaves.
      if ((e.relatedTarget as Element | null)?.closest?.("[data-call]")) return;
      setHot((state.current.hot = -1));
    };
    const click = (e: MouseEvent) => {
      const i = nearest(e);
      if (i >= 0) location.hash = state.current.list[i].href;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("click", click);
    return () => {
      cancelAnimationFrame(frame);
      frame = 0;
      visible = false;
      fit.disconnect();
      seen.disconnect();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("click", click);
      art.end();
    };
  }, [wood, crown]);
  useEffect(() => {
    state.current.redraw();
  }, [hot]);
  const ready = useRef("");
  useEffect(() => {
    if (ready.current && ready.current !== colours) state.current.repaint();
    ready.current = colours;
  }, [colours]);

  const point = (i: number) => setHot((state.current.hot = i));
  return (
    <div
      className={
        "specimen" +
        (calls.length > 12 ? " many" : "") +
        (flat ? " flat" : "") +
        (crown || flat ? "" : " waiting")
      }
      ref={box}
    >
      <canvas ref={canvas} aria-hidden="true" key={shape} />
      <svg className="leads" ref={lines} aria-hidden="true">
        {calls.map((x) => (
          <path
            key={x.id}
            className={
              x.tone + (hot >= 0 && list[hot]?.id === x.id ? " on" : "")
            }
          />
        ))}
      </svg>
      <div className="say">
        {title}
        {children}
        <ul className="key">
          {legend.map(([tone, text]) => (
            <li key={text} className={tone}>
              {text}
            </li>
          ))}
        </ul>
        <ul className="readout">
          {facts.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
      {inset && <div className="inset">{inset}</div>}
      <ol className="calls">
        {calls.length > 0 && (
          <li className="heads">
            {heads[0]} <span>{heads[1]}</span>
          </li>
        )}
        {calls.map((x, i) => (
          <li key={x.id}>
            <a
              data-call={i}
              className={x.tone}
              href={x.href}
              title={`${x.name} · ${x.note}`}
              onPointerEnter={() => point(list.indexOf(x))}
              onPointerLeave={() => point(-1)}
              onFocus={() => point(list.indexOf(x))}
              onBlur={() => point(-1)}
            >
              <b>{x.name}</b>
              <span>{n(x.count)}</span>
            </a>
          </li>
        ))}
      </ol>
      {hot >= 0 && list[hot] && !calls.includes(list[hot]) && (
        <a className="tip" ref={tip} href={list[hot].href}>
          <b>{list[hot].name}</b>
          {list[hot].note}
        </a>
      )}
    </div>
  );
}

// The text stays when the drawing fails.
export class Specimen extends Component<ComponentProps<typeof Tree>> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return <Tree {...this.props} />;
    return (
      <div className="specimen flat">
        <div className="say">
          {this.props.title}
          {this.props.children}
        </div>
      </div>
    );
  }
}

// A framed line, as on a measuring instrument.
export function Spark({
  title,
  note,
  values,
}: {
  title: string;
  note: string;
  values: number[];
}) {
  const low = Math.min(...values),
    span = Math.max(...values) - low || 1;
  const at = (v: number, i: number) =>
    `${((i / (values.length - 1)) * 196 + 2).toFixed(1)},${(44 - ((v - low) / span) * 38).toFixed(1)}`;
  return (
    <>
      <b>{title}</b>
      <small>{note}</small>
      <svg viewBox="0 0 204 50" aria-hidden="true">
        <path d={"M" + values.map(at).join("L")} />
        <rect
          x={195}
          y={Number(at(values.at(-1)!, 1).split(",")[1]) - 3}
          width="6"
          height="6"
        />
      </svg>
    </>
  );
}
