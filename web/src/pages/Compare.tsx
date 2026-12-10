import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { load, useJSON } from "../lib/data";
import type { DestinationFile, IndexDestination, IndexFile } from "../lib/types";
import { MONTHS, MONTHS_LONG, monthRanges, monthSet } from "../lib/months";
import { kindLabel, nf, norm } from "../lib/format";
import { compact } from "../lib/chart";
import { fitPlot, useSize } from "../lib/useSize";
import { Img } from "../components/Img";
import { Icon } from "../components/Icon";
import { MonthStrip } from "../components/MonthStrip";
import { LoadError, Loading } from "../components/State";

const MAX = 3;
type Metric = "comfort" | "temp" | "rain";
const METRICS: { key: Metric; label: string; unit: string }[] = [
  { key: "comfort", label: "Comfort", unit: "score" }, { key: "temp", label: "Temperature", unit: "°C" }, { key: "rain", label: "Rain", unit: "mm" },
];

// Destination files for the chosen keys, loaded in parallel and kept in order.
function useDestinations(keys: string[]) {
  const [files, setFiles] = useState<Record<string, DestinationFile>>({});
  useEffect(() => {
    let alive = true;
    keys.filter((k) => !files[k]).forEach((k) => load<DestinationFile>(`destinations/${k}.json`).then((f) => alive && setFiles((s) => ({ ...s, [k]: f })), () => {}));
    return () => { alive = false; };
  }, [keys.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return keys.map((k) => files[k]);
}

// Type-ahead picker for adding a destination to the comparison.
function AddPicker({ index, taken, onPick }: { index: IndexFile; taken: string[]; onPick: (k: string) => void }) {
  const [q, setQ] = useState(""), [open, setOpen] = useState(false), [act, setAct] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const cname = useMemo(() => new Map(index.countries.map((c) => [c.key, c.name])), [index]);
  const items = useMemo(() => {
    const n = norm(q.trim());
    return index.destinations.filter((d) => !taken.includes(d.key) && (!n || norm(d.name).includes(n) || norm(cname.get(d.country_key) ?? "").includes(n)))
      .sort((a, b) => (b.highlights ?? 0) - (a.highlights ?? 0)).slice(0, 8);
  }, [index, q, taken, cname]);
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away); return () => document.removeEventListener("mousedown", away);
  }, []);
  const pick = (k: string) => { onPick(k); setQ(""); setOpen(false); };
  return (
    <div className="cmp-add" ref={box}>
      <label className="xsearch"><Icon name="search" size={17} />
        <input value={q} placeholder="Add a destination to compare" aria-label="Add a destination" onFocus={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setOpen(true); setAct(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setAct((a) => Math.min(items.length - 1, a + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAct((a) => Math.max(0, a - 1)); }
            else if (e.key === "Enter" && items[act]) { e.preventDefault(); pick(items[act].key); }
            else if (e.key === "Escape") setOpen(false);
          }} />
      </label>
      <AnimatePresence>{open && items.length > 0 && (
        <motion.ul className="cmp-menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
          {items.map((d, i) => (
            <li key={d.key}><button className={i === act ? "act" : ""} onMouseEnter={() => setAct(i)} onMouseDown={(e) => { e.preventDefault(); pick(d.key); }}>
              <span className="th">{d.hero && <Img photo={d.hero} size={800} alt="" showCredit={false} />}</span>
              <span><b>{d.name}</b><em>{cname.get(d.country_key)} · {kindLabel(d.kind)}</em></span>
            </button></li>
          ))}
        </motion.ul>
      )}</AnimatePresence>
    </div>
  );
}

// One chart, the chosen measure for every destination as a line, with a month readout on hover.
function OverlayChart({ files, names }: { files: DestinationFile[]; names: string[] }) {
  const [ref, W, CH] = useSize<HTMLDivElement>();
  const [metric, setMetric] = useState<Metric>("comfort");
  const [hover, setHover] = useState<number | null>(null);
  const series = files.map((f) => [...(f.climate?.months ?? [])].sort((a, b) => a.month_num - b.month_num).map((m) =>
    metric === "comfort" ? m.comfort_score : metric === "temp" ? m.temp_mean_c : m.rain_mm_month));
  const all = series.flat().filter((v): v is number => v != null);
  if (!all.length) return <p className="muted">No climate data for these destinations.</p>;
  const lo = metric === "comfort" ? 0 : metric === "temp" ? Math.floor((Math.min(...all) - 2) / 5) * 5 : 0;
  const hi = metric === "comfort" ? 100 : metric === "temp" ? Math.ceil((Math.max(...all) + 2) / 5) * 5 : Math.ceil(Math.max(...all) / 50) * 50 || 50;
  const L = 40, R = 12, TOP = 14, XL = 24, P = fitPlot(CH, TOP + XL, 200, 520), H = TOP + P + XL;
  const bw = Math.max(0, W - L - R) / 12, x = (i: number) => L + bw * i + bw / 2, y = (v: number) => TOP + P - ((v - lo) / Math.max(1, hi - lo)) * P;
  const unit = METRICS.find((m) => m.key === metric)!.unit;
  const fmt = (v: number | null | undefined) => (v == null ? "–" : metric === "temp" ? `${v.toFixed(1)}°` : `${Math.round(v)}`);
  return (
    <div className="cc-wrap">
      <div className="cc-head">
        <div className="seg-ctl" role="tablist" aria-label="Measure">
          {METRICS.map((m) => (
            <button key={m.key} role="tab" aria-selected={metric === m.key} className={metric === m.key ? "on" : ""} onClick={() => setMetric(m.key)}>
              {metric === m.key && <motion.span layoutId="cmp-metric" className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}<span>{m.label}</span>
            </button>
          ))}
        </div>
        <div className="cc-legend">{names.map((n, i) => <span key={n + i}><i className={`sw cmp-${i + 1}`} />{n}</span>)}</div>
      </div>
      <div className="cc" ref={ref} onMouseLeave={() => setHover(null)}>
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={`${METRICS.find((m) => m.key === metric)!.label} by month for ${names.join(", ")}`}>
            {[lo, (lo + hi) / 2, hi].map((t) => (
              <g key={t}><line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text className="axis" x={L - 8} y={y(t) + 4} textAnchor="end">{Math.round(t)}</text></g>
            ))}
            {MONTHS.map((m, i) => <text key={m} className={`axis${hover === i ? " on" : ""}`} x={x(i)} y={H - 6} textAnchor="middle">{W < 520 ? m[0] : m}</text>)}
            {hover != null && <line className="xhair" x1={x(hover)} x2={x(hover)} y1={TOP} y2={TOP + P} />}
            {series.map((s, si) => {
              const d = s.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" L");
              return (
                <g key={si} className={`cmp-line cmp-${si + 1}`}>
                  <motion.path d={`M${d}`} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, delay: si * 0.12 }} />
                  {s.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 3} />)}
                </g>
              );
            })}
            {MONTHS.map((m, i) => <rect key={m} x={x(i) - bw / 2} y={TOP} width={bw} height={P} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} />)}
          </svg>
        )}
        {hover != null && (
          <div className="cc-tip cmp-tip" style={{ left: Math.min(Math.max(x(hover), 90), W - 90) }}>
            <b>{MONTHS_LONG[hover]}</b>
            {names.map((n, i) => <span key={n + i}><i className={`sw cmp-${i + 1}`} />{n}<em>{fmt(series[i]?.[hover])} {metric === "temp" ? "" : unit}</em></span>)}
          </div>
        )}
      </div>
      <p className="source">Comfort blends temperature, dryness and clear skies (0–100). Temperature and rain: WorldClim 2.1 normals; humidity and cloud: NASA POWER.</p>
    </div>
  );
}

function Column({ d, f, i, country, onRemove }: { d: IndexDestination; f?: DestinationFile; i: number; country?: string; onRemove: () => void }) {
  const best = monthSet(d.best_months);
  const places = f?.places_by_category ? Object.values(f.places_by_category).reduce((a, b) => a + (b ?? 0), 0) : null;
  const top = f?.highlights?.slice(0, 3).map((h) => h.title) ?? (d.top_highlights ?? []).map((h) => (typeof h === "string" ? h : h?.title ?? "")).slice(0, 3);
  const months = f?.climate?.months ?? [];
  const warm = months.length ? Math.max(...months.map((m) => m.temp_max_c ?? -99)) : null;
  const wet = months.length ? months.reduce((a, m) => a + (m.rain_mm_month ?? 0), 0) : null;
  return (
    <motion.article className={`cmp-col cmp-b${i + 1}`} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.3 }}>
      <div className="cmp-ph">
        {d.hero && <Img photo={d.hero} size={800} alt="" showCredit={false} />}
        <button className="cmp-x" onClick={onRemove} aria-label={`Remove ${d.name}`}><Icon name="x" size={15} /></button>
        <div className="cmp-ph-in"><i className={`sw cmp-${i + 1}`} /><span><Link to={`/d/${d.key}`}>{d.name}</Link><em>{country} · {kindLabel(d.kind)}</em></span></div>
      </div>
      <div className="cmp-body">
        <MonthStrip best={best} />
        <dl>
          <div><dt>Best months</dt><dd>{monthRanges(best)}</dd></div>
          <div><dt>Peak comfort</dt><dd>{d.peak_comfort ?? "–"}<small>/100</small></dd></div>
          <div><dt>Warmest high</dt><dd>{warm != null && warm > -99 ? `${Math.round(warm)}°C` : "–"}</dd></div>
          <div><dt>Rain per year</dt><dd>{wet != null ? `${nf.format(Math.round(wet))} mm` : "–"}</dd></div>
          <div><dt>Top sights</dt><dd>{d.highlights ?? 0}</dd></div>
          <div><dt>Places mapped</dt><dd>{places != null ? compact.format(places) : "–"}</dd></div>
        </dl>
        {top.length > 0 && <p className="cmp-top">{top.filter(Boolean).join(" · ")}</p>}
      </div>
    </motion.article>
  );
}

// Two or three destinations side by side. The selection lives in the URL (?d=Q1,Q2,Q3) so a comparison can be shared.
export default function Compare() {
  const { data: index, error } = useJSON<IndexFile>("index.json");
  const [params, setParams] = useSearchParams();
  const byKey = useMemo(() => new Map((index?.destinations ?? []).map((d) => [d.key, d])), [index]);
  const cname = useMemo(() => new Map((index?.countries ?? []).map((c) => [c.key, c.name])), [index]);
  const defaults = useMemo(() => {
    const seen = new Set<string>();
    return [...(index?.destinations ?? [])].filter((d) => d.hero && d.kind === "city").sort((a, b) => (b.highlights ?? 0) - (a.highlights ?? 0))
      .filter((d) => (seen.has(d.country_key) ? false : (seen.add(d.country_key), true))).slice(0, 3).map((d) => d.key);
  }, [index]);
  const keys = (params.get("d")?.split(",").filter((k) => byKey.has(k)) ?? defaults).slice(0, MAX);
  const files = useDestinations(keys);
  const setKeys = (ks: string[]) => setParams(new URLSearchParams(ks.length ? { d: ks.join(",") } : { d: "" }), { replace: true });

  if (error) return <LoadError message={error} />;
  if (!index) return <Loading label="Loading destinations" />;
  const chosen = keys.map((k) => byKey.get(k)!).filter(Boolean);
  const ready = files.filter(Boolean) as DestinationFile[];

  return (
    <div className="page-fit compare">
      <div className="pg-head">
        <div><p className="eyebrow">Compare</p><h1>Side by side</h1></div>
        {chosen.length < MAX ? <AddPicker index={index} taken={keys} onPick={(k) => setKeys([...keys, k])} />
          : <p className="muted">Remove one to add another. Up to {MAX} at a time.</p>}
      </div>
      {chosen.length === 0 ? (
        <div className="panel fill center-msg"><div><Icon name="columns" size={28} /><h3>Pick destinations to compare</h3><p className="muted">Search above to add up to three.</p></div></div>
      ) : (
        <>
          <section className="cmp-cols" style={{ gridTemplateColumns: `repeat(${chosen.length}, minmax(0, 1fr))` }}>
            <AnimatePresence initial={false}>
              {chosen.map((d, i) => <Column key={d.key} d={d} f={files[i]} i={i} country={cname.get(d.country_key)} onRemove={() => setKeys(keys.filter((k) => k !== d.key))} />)}
            </AnimatePresence>
          </section>
          <section className="panel fill cmp-chart">
            {ready.length === chosen.length ? <OverlayChart files={ready} names={chosen.map((d) => d.name)} /> : <Loading label="Loading climate" />}
          </section>
        </>
      )}
    </div>
  );
}
