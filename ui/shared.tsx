import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X, Search } from "lucide-react";
import { change, n, color, params } from "./data";
export const Dot = ({ s }: { s: string }) => (
  <i style={{ background: color[s] || "var(--mute)" }} />
);
export const Label = ({ s }: { s: string }) => (
  <span className="label">
    <Dot s={s} />
    {s}
  </span>
);
export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="empty">{children}</div>
);
export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}
export function SearchBox({
  placeholder = "Filter results",
}: {
  placeholder?: string;
}) {
  return (
    <label className="search">
      <Search />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={params().q || ""}
        onChange={(e) => change({ q: e.target.value })}
      />
    </label>
  );
}
export function Filter({
  name,
  title,
  options,
}: {
  name: string;
  title: string;
  options: string[];
}) {
  return (
    <select
      aria-label={title}
      value={params()[name] || ""}
      onChange={(e) => change({ [name]: e.target.value })}
    >
      <option value="">{title}</option>
      {options.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </select>
  );
}
export function Table<T>({
  cols,
  rows,
  render,
  size = 30,
  pager = "page",
}: {
  cols: string[];
  rows: T[];
  render: (r: T) => ReactNode;
  size?: number;
  // Each table on one page needs its own page parameter.
  pager?: string;
}) {
  const page = Math.min(
    Math.max(0, Number(params()[pager]) || 0),
    Math.max(0, Math.ceil(rows.length / size) - 1),
  );
  return !rows.length ? (
    <Empty>No matching records</Empty>
  ) : (
    <>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(page * size, (page + 1) * size).map((r, i) => (
              <tr key={i}>{render(r)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > size && (
        <footer>
          {n(page * size + 1)}–{n(Math.min(rows.length, (page + 1) * size))} of{" "}
          {n(rows.length)}
          <button
            aria-label="Previous page"
            disabled={!page}
            onClick={() => change({ [pager]: String(page - 1) })}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label="Next page"
            disabled={(page + 1) * size >= rows.length}
            onClick={() => change({ [pager]: String(page + 1) })}
          >
            <ChevronRight />
          </button>
        </footer>
      )}
    </>
  );
}
export function Dialog({
  title,
  close,
  small,
  children,
}: {
  title: string;
  close: () => void;
  small?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={small ? "small" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        <article>{children}</article>
      </div>
    </dialog>
  );
}
