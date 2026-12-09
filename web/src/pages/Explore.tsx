import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useJSON } from "../lib/data";
import type { IndexDestination, IndexFile } from "../lib/types";
import { MONTHS, MONTHS_LONG, monthSet } from "../lib/months";
import { norm } from "../lib/format";
import { Icon } from "../components/Icon";
import { DestTile } from "../components/DestTile";
import { LoadError, Loading } from "../components/State";

type Sort = "match" | "sights" | "comfort" | "az";
const SORTS: { key: Sort; label: string }[] = [
  { key: "match", label: "Best match" }, { key: "sights", label: "Most sights" }, { key: "comfort", label: "Peak comfort" }, { key: "az", label: "A–Z" },
];
const TYPES = [{ key: "", label: "All" }, { key: "city", label: "Cities" }, { key: "other_destination", label: "Region & nature" }];

// Every destination, filtered by month, country, type and text. Filters live in the URL so a view can be shared.
export default function Explore() {
  const { data: index, error } = useJSON<IndexFile>("index.json");
  const [params, setParams] = useSearchParams();
  const month = Number(params.get("m")) || 0, country = params.get("c") ?? "", type = params.get("t") ?? "", q = params.get("q") ?? "";
  const sort = (params.get("s") as Sort) || "match";
  const set = (k: string, v: string | number) => {
    const p = new URLSearchParams(params);
    if (v === "" || v === 0) p.delete(k); else p.set(k, String(v));
    setParams(p, { replace: true });
  };

  const cname = useMemo(() => new Map((index?.countries ?? []).map((c) => [c.key, c.name])), [index]);
  const list = useMemo(() => {
    if (!index) return [] as IndexDestination[];
    const nq = norm(q.trim());
    const out = index.destinations.filter((d) =>
      (!month || monthSet(d.best_months).has(month)) && (!country || d.country_key === country) && (!type || d.kind === type) &&
      (!nq || norm(d.name).includes(nq) || norm(cname.get(d.country_key) ?? "").includes(nq) ||
        (d.top_highlights ?? []).some((h) => norm(typeof h === "string" ? h : h?.title ?? "").includes(nq))));
    const by: Record<Sort, (a: IndexDestination, b: IndexDestination) => number> = {
      match: (a, b) => Number(Boolean(b.hero)) - Number(Boolean(a.hero)) || (b.highlights ?? 0) - (a.highlights ?? 0) || (b.peak_comfort ?? 0) - (a.peak_comfort ?? 0),
      sights: (a, b) => (b.highlights ?? 0) - (a.highlights ?? 0),
      comfort: (a, b) => (b.peak_comfort ?? 0) - (a.peak_comfort ?? 0),
      az: (a, b) => a.name.localeCompare(b.name),
    };
    return out.sort(by[sort] ?? by.match);
  }, [index, month, country, type, q, sort, cname]);

  if (error) return <LoadError message={error} />;
  if (!index) return <Loading label="Loading destinations" />;
  const countries = [...index.countries].sort((a, b) => a.name.localeCompare(b.name));
  const filtered = Boolean(month || country || type || q);

  return (
    <div className="page-fit explore">
      <div className="pg-head">
        <div><p className="eyebrow">Explore</p><h1>{month ? <>Great in {MONTHS_LONG[month - 1]}</> : <>All {index.destinations.length} destinations</>}</h1></div>
        <p className="muted">Filter by month, country and type. Each tile shows the months with the most comfortable weather.</p>
      </div>

      <div className="xbar panel">
        <label className="xsearch"><Icon name="search" size={17} />
          <input value={q} onChange={(e) => set("q", e.target.value)} placeholder="Search a place, country or sight" aria-label="Search destinations" />
          {q && <button type="button" onClick={() => set("q", "")} aria-label="Clear search"><Icon name="x" size={14} /></button>}
        </label>
        <div className="xmonths" role="group" aria-label="Best month">
          <button className={!month ? "on" : ""} onClick={() => set("m", 0)}>Any</button>
          {MONTHS.map((m, i) => (
            <button key={m} className={month === i + 1 ? "on" : ""} onClick={() => set("m", month === i + 1 ? 0 : i + 1)} aria-pressed={month === i + 1} title={`Great in ${MONTHS_LONG[i]}`}>
              {month === i + 1 && <motion.span layoutId="x-month" className="ms-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}<span>{m}</span>
            </button>
          ))}
        </div>
        <div className="xrow">
          <label className="xsel"><Icon name="globe" size={15} />
            <select value={country} onChange={(e) => set("c", e.target.value)} aria-label="Country">
              <option value="">All countries</option>
              {countries.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
            </select><Icon name="chevron" size={15} />
          </label>
          <div className="seg-ctl" role="group" aria-label="Type">
            {TYPES.map((t) => (
              <button key={t.key || "all"} className={type === t.key ? "on" : ""} onClick={() => set("t", t.key)} aria-pressed={type === t.key}>
                {type === t.key && <motion.span layoutId="x-type" className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}<span>{t.label}</span>
              </button>
            ))}
          </div>
          <label className="xsel"><Icon name="trend" size={15} />
            <select value={sort} onChange={(e) => set("s", e.target.value === "match" ? "" : e.target.value)} aria-label="Sort">
              {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select><Icon name="chevron" size={15} />
          </label>
          <span className="xcount"><b>{list.length}</b> of {index.destinations.length}
            {filtered && <button className="linkbtn" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Clear filters</button>}</span>
        </div>
      </div>

      {list.length ? (
        <div className="tile-grid">
          <AnimatePresence initial={false}>{list.map((d, i) => <DestTile key={d.key} d={d} i={i} month={month || undefined} />)}</AnimatePresence>
        </div>
      ) : (
        <div className="panel fill center-msg">
          <div><Icon name="compass" size={28} /><h3>No destinations match</h3>
            <p className="muted">Try another month or country, or clear the filters.</p>
            <button className="btn ghost" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Clear filters</button></div>
        </div>
      )}
    </div>
  );
}
