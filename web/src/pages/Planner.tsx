import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useJSON } from "../lib/data";
import type { IndexDestination, IndexFile } from "../lib/types";
import { MONTHS, MONTHS_LONG, monthRanges, monthSet } from "../lib/months";
import { kindLabel, nf } from "../lib/format";
import { Img } from "../components/Img";
import { Icon } from "../components/Icon";
import { MonthStrip } from "../components/MonthStrip";
import { LoadError, Loading } from "../components/State";

type Style = "mix" | "city" | "nature";
const LENGTHS = [5, 7, 10, 14];
const STYLES: { key: Style; label: string }[] = [{ key: "mix", label: "Mix" }, { key: "city", label: "Cities" }, { key: "nature", label: "Nature" }];

const km = (a: IndexDestination, b: IndexDestination) => {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return 0;
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
};
const titles = (d: IndexDestination) => (d.top_highlights ?? []).map((h) => (typeof h === "string" ? h : h?.title ?? "")).filter(Boolean);

function score(d: IndexDestination, month: number, style: Style) {
  const inBest = monthSet(d.best_months).has(month);
  let s = (inBest ? 100 : 25) + Math.min(d.highlights ?? 0, 20) * 2.5 + (d.peak_comfort ?? 0) * 0.3 + (d.hero ? 10 : 0);
  if (style === "city" && d.kind !== "city") s -= 70;
  if (style === "nature" && d.kind === "city") s -= 70;
  return s;
}

// Country with the most destinations at their best in the month (ties: more verified sights).
function bestCountry(index: IndexFile, month: number) {
  const tally = new Map<string, { n: number; s: number }>();
  index.destinations.forEach((d) => {
    if (!monthSet(d.best_months).has(month)) return;
    const t = tally.get(d.country_key) ?? { n: 0, s: 0 };
    tally.set(d.country_key, { n: t.n + 1, s: t.s + (d.highlights ?? 0) });
  });
  return [...tally.entries()].sort((a, b) => b[1].n - a[1].n || b[1].s - a[1].s)[0]?.[0] ?? index.countries[0]?.key;
}

// Pick stops (best scores, no two within 20 km), order them as a short route, then share the days by sights.
function plan(index: IndexFile, country: string, month: number, days: number, style: Style) {
  const pool = index.destinations.filter((d) => d.country_key === country && d.lat != null)
    .map((d) => ({ d, s: score(d, month, style) })).sort((a, b) => b.s - a.s);
  const want = Math.max(2, Math.min(6, Math.round(days / 2.5)));
  const picked: IndexDestination[] = [];
  for (const { d } of pool) {
    if (picked.length >= want) break;
    if (picked.some((p) => km(p, d) < 20)) continue;
    picked.push(d);
  }
  if (picked.length < 2) return null;
  // Nearest-neighbour route from the best-scored stop.
  const route = [picked[0]], rest = picked.slice(1);
  while (rest.length) {
    const last = route[route.length - 1];
    rest.sort((a, b) => km(last, a) - km(last, b));
    route.push(rest.shift()!);
  }
  const weights = route.map((d) => 1 + Math.min(d.highlights ?? 0, 20) / 10);
  const total = weights.reduce((a, b) => a + b, 0);
  const alloc = weights.map((w) => Math.max(1, Math.floor((w / total) * days)));
  for (let left = days - alloc.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i = (i + 1) % alloc.length) alloc[i]++;
  for (let over = alloc.reduce((a, b) => a + b, 0) - days, i = alloc.length - 1; over > 0 && alloc.some((a) => a > 1); i = (i - 1 + alloc.length) % alloc.length) if (alloc[i] > 1) { alloc[i]--; over--; }
  let day = 1;
  const stops = route.map((d, i) => { const s = { d, from: day, to: day + alloc[i] - 1, leg: i ? km(route[i - 1], d) : 0 }; day += alloc[i]; return s; });
  return { stops, distance: stops.reduce((a, s) => a + s.leg, 0), atBest: route.filter((d) => monthSet(d.best_months).has(month)).length, pool: pool.map((p) => p.d) };
}

// A small map: every destination in the country as a dot, the route drawn on top.
function RouteMap({ pool, stops }: { pool: IndexDestination[]; stops: { d: IndexDestination }[] }) {
  const pts = pool.filter((d) => d.lat != null && d.lon != null);
  const lats = pts.map((d) => d.lat!), lons = pts.map((d) => d.lon!);
  const midLat = ((Math.min(...lats) + Math.max(...lats)) / 2) * (Math.PI / 180);
  const W = 400, H = 300, pad = 28;
  const spanX = Math.max(0.5, (Math.max(...lons) - Math.min(...lons)) * Math.cos(midLat)), spanY = Math.max(0.5, Math.max(...lats) - Math.min(...lats));
  const k = Math.min((W - 2 * pad) / spanX, (H - 2 * pad) / spanY);
  const ox = (W - spanX * k) / 2, oy = (H - spanY * k) / 2;
  const X = (d: IndexDestination) => ox + (d.lon! - Math.min(...lons)) * Math.cos(midLat) * k, Y = (d: IndexDestination) => oy + (Math.max(...lats) - d.lat!) * k;
  const path = stops.map((s, i) => `${i ? "L" : "M"}${X(s.d).toFixed(1)},${Y(s.d).toFixed(1)}`).join(" ");
  return (
    <svg className="pl-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Route through ${stops.map((s) => s.d.name).join(", ")}`}>
      {pts.map((d) => <circle key={d.key} className="pl-dot" cx={X(d)} cy={Y(d)} r={2.6} />)}
      <motion.path key={path} className="pl-route" d={path} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: "easeInOut" }} />
      {stops.map((s, i) => (
        <motion.g key={s.d.key} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25 + i * 0.15 }} style={{ transformOrigin: `${X(s.d)}px ${Y(s.d)}px` }}>
          <circle className="pl-stop" cx={X(s.d)} cy={Y(s.d)} r={11} /><text className="pl-num" x={X(s.d)} y={Y(s.d) + 4} textAnchor="middle">{i + 1}</text>
        </motion.g>
      ))}
    </svg>
  );
}

export default function Planner() {
  const { data: index, error } = useJSON<IndexFile>("index.json");
  const [params, setParams] = useSearchParams();
  const month = Number(params.get("m")) || new Date().getMonth() + 1;
  const days = LENGTHS.includes(Number(params.get("n"))) ? Number(params.get("n")) : 7;
  const style = (["mix", "city", "nature"].includes(params.get("st") ?? "") ? params.get("st") : "mix") as Style;
  const chosen = params.get("c") ?? "";
  const set = (k: string, v: string | number) => { const p = new URLSearchParams(params); if (v === "" ) p.delete(k); else p.set(k, String(v)); setParams(p, { replace: true }); };

  const country = useMemo(() => (index ? chosen || bestCountry(index, month) : ""), [index, chosen, month]);
  const result = useMemo(() => (index && country ? plan(index, country, month, days, style) : null), [index, country, month, days, style]);
  if (error) return <LoadError message={error} />;
  if (!index) return <Loading label="Loading destinations" />;
  const cname = new Map(index.countries.map((c) => [c.key, c.name]));
  const countries = [...index.countries].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="page-fit planner">
      <div className="pg-head">
        <div><p className="eyebrow">Trip planner</p><h1>{days} days in {cname.get(country)}, {MONTHS_LONG[month - 1]}</h1></div>
        <p className="muted">Stops with great weather that month, ranked by verified sights and ordered to keep travel short.</p>
      </div>
      <div className="pl-grid">
        <aside className="panel pl-form">
          <div className="pl-field"><span className="k">When</span>
            <div className="xmonths compact" role="group" aria-label="Month">
              {MONTHS.map((m, i) => (
                <button key={m} className={month === i + 1 ? "on" : ""} onClick={() => set("m", i + 1)} aria-pressed={month === i + 1}>
                  {month === i + 1 && <motion.span layoutId="pl-month" className="ms-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}<span>{m}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="pl-field"><span className="k">How long</span>
            <div className="seg-ctl" role="group" aria-label="Trip length">
              {LENGTHS.map((n) => (
                <button key={n} className={days === n ? "on" : ""} onClick={() => set("n", n)} aria-pressed={days === n}>
                  {days === n && <motion.span layoutId="pl-len" className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}<span>{n} days</span>
                </button>
              ))}
            </div>
          </div>
          <div className="pl-field"><span className="k">Style</span>
            <div className="seg-ctl" role="group" aria-label="Style">
              {STYLES.map((s) => (
                <button key={s.key} className={style === s.key ? "on" : ""} onClick={() => set("st", s.key === "mix" ? "" : s.key)} aria-pressed={style === s.key}>
                  {style === s.key && <motion.span layoutId="pl-style" className="seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}<span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="pl-field"><span className="k">Where</span>
            <label className="xsel wide"><Icon name="globe" size={15} />
              <select value={chosen} onChange={(e) => set("c", e.target.value)} aria-label="Country">
                <option value="">Best for {MONTHS_LONG[month - 1]} ({cname.get(bestCountry(index, month))})</option>
                {countries.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
              </select><Icon name="chevron" size={15} />
            </label>
          </div>
          {result && <div className="pl-map-wrap"><RouteMap pool={result.pool} stops={result.stops} /></div>}
          {result && (
            <div className="pl-sum">
              <span><b>{result.stops.length}</b> stops</span><span><b>~{nf.format(Math.round(result.distance / 10) * 10)}</b> km between stops</span>
              <span><b>{result.atBest}/{result.stops.length}</b> at their best</span>
            </div>
          )}
        </aside>
        <section className="pl-list">
          {!result ? (
            <div className="panel fill center-msg"><p className="muted">Not enough destinations for this choice. Try another style or country.</p></div>
          ) : (
            <ol>
              <AnimatePresence mode="popLayout" initial={false}>
                {result.stops.map((s, i) => {
                  const best = monthSet(s.d.best_months), good = best.has(month), hl = titles(s.d).slice(0, 3);
                  return (
                    <motion.li key={`${s.d.key}-${days}-${month}`} layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0, transition: { delay: i * 0.06 } }} exit={{ opacity: 0 }}>
                      {i > 0 && <span className="pl-leg"><Icon name="arrow" size={13} />{s.leg < 1 ? "nearby" : `~${nf.format(Math.round(s.leg))} km`}</span>}
                      <Link to={`/d/${s.d.key}`} className="pl-stop-card">
                        <span className="pl-ph">{s.d.hero && <Img photo={s.d.hero} size={800} alt="" showCredit={false} />}<em>{i + 1}</em></span>
                        <span className="pl-txt">
                          <span className="pl-days">{s.from === s.to ? `Day ${s.from}` : `Days ${s.from}–${s.to}`} · {kindLabel(s.d.kind)}</span>
                          <b>{s.d.name}</b>
                          <span className={`pl-fit ${good ? "ok" : "warn"}`}>{good ? `Great in ${MONTHS_LONG[month - 1]}` : `Best ${monthRanges(best)}`}</span>
                          {hl.length > 0 && <span className="pl-hl">{hl.join(" · ")}</span>}
                          <MonthStrip best={best} current={month} />
                        </span>
                        <Icon name="arrow" size={16} />
                      </Link>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ol>
          )}
          <p className="source">Built from Odyssey's own data: comfort by month, verified sights and distances between destinations. Check transport and opening times before you go.</p>
        </section>
      </div>
    </div>
  );
}
