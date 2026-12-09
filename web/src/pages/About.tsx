import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useJSON } from "../lib/data";
import type { IndexFile, TrustFile } from "../lib/types";
import { fmtDate, nf } from "../lib/format";
import { compact } from "../lib/chart";
import { Icon, type IconName } from "../components/Icon";
import { Tabs } from "../components/Tabs";
import { StatusBadge, type Tone } from "../components/Status";
import { LoadError, Loading } from "../components/State";

type ATab = "pipeline" | "sources" | "quality" | "credits";

const STAGES: { n: string; title: string; icon: IconName; text: string; tech: string[] }[] = [
  { n: "01", title: "Open data sources", icon: "globe", text: "Wikidata, Wikipedia, Wikivoyage, Overture, OpenStreetMap, Foursquare, climate normals, ECB, World Bank, travel advisories, visa rules and holidays.", tech: ["REST", "SPARQL", "dumps"] },
  { n: "02", title: "Ingestion", icon: "days", text: "Databricks jobs land every response as raw Delta tables, logged with row counts. Daily, weekly and monthly schedules.", tech: ["Databricks", "DuckDB", "Lakeflow"] },
  { n: "03", title: "Lakehouse", icon: "landmark", text: "Bronze keeps what arrived, silver cleans and matches places across sources, gold is a tested star schema.", tech: ["Unity Catalog", "dbt", "Spark"] },
  { n: "04", title: "ML and scoring", icon: "sparkles", text: "A place-matching model merges duplicates; comfort scores rank months; Wikipedia demand ranks sights.", tech: ["scikit-learn", "MLflow"] },
  { n: "05", title: "Snapshot", icon: "check", text: "Gold is exported as JSON with a SHA-256 manifest. The server verifies every file, then swaps releases atomically.", tech: ["checksums", "cron"] },
  { n: "06", title: "This site", icon: "compass", text: "A static React app reads the snapshot: fast, cacheable, and still up if the pipeline is paused.", tech: ["React", "TypeScript", "nginx"] },
];
const LAYERS = [
  { name: "Bronze", cls: "b", text: "Every response as it arrived, one table per source, with batch ids and payload hashes.", tables: ["wikidata_raw", "wikivoyage_raw", "notable_places_raw", "climate_worldclim_raw", "fx_raw", "advisories_raw", "visa_raw", "worldbank_raw"] },
  { name: "Silver", cls: "s", text: "Cleaned and conformed. Places from three sources are matched into one record each: candidate pairs, features, model, clusters.", tables: ["stg_overture_places", "stg_foursquare_places", "er_candidate_pairs", "er_pair_features", "er_mutual_matches", "er_place_clusters", "silver_climate_monthly"] },
  { name: "Gold", cls: "g", text: "A tested star schema and the marts this site reads, exported as JSON with checksums.", tables: ["dim_destination", "dim_place", "fact_destination_climate_month", "fact_fx_rate_daily", "fact_visa_requirement", "fact_advisory", "mart_destination_highlights", "mart_country_profile"] },
];
const SCHEDULE = [
  { k: "Daily", v: "Advisories and exchange rates, rebuilt and exported" },
  { k: "Weekly", v: "Full build: reference data, climate, photos, matching model, sights" },
  { k: "Monthly", v: "Places from Overture, Foursquare and Wikidata" },
  { k: "Every 30 min", v: "The server checks for a new snapshot" },
];
const TESTS = [
  "Every country has at least 5 destinations and a complete profile",
  "Every destination has 12 months of climate",
  "Visa rules cover at least 150 passports per country",
  "Holidays cover the current year",
  "No sight is a stadium, office, event or other excluded type",
  "One current travel advisory per country",
];
const STACK = ["Databricks", "Unity Catalog", "Delta Lake", "Spark", "dbt", "DuckDB", "Lakeflow", "scikit-learn", "MLflow", "Terraform", "Asset Bundles", "GitHub Actions", "Python", "Docker", "nginx", "React", "TypeScript", "Vite", "Framer Motion"];
const ATTRIBUTION = [
  ["Places", "© OpenStreetMap contributors (ODbL) · Overture Maps Foundation · Foursquare Open Source Places (Apache-2.0)"],
  ["Knowledge", "Wikidata (CC0) · Wikipedia pageviews (CC0) · Wikivoyage (CC BY-SA)"],
  ["Photos", "Wikimedia Commons; each photo is credited with its author and licence where it appears"],
  ["Climate", "WorldClim 2.1 normals · NASA POWER"],
  ["Money and tourism", "Source: ECB statistics · World Bank (CC BY 4.0)"],
  ["Travel advice", "Auswärtiges Amt (German Federal Foreign Office), shown in full and never summarised"],
  ["Visas and holidays", "Passport Index dataset (MIT) · Python holidays package (MIT)"],
];

const ago = (iso?: string | null) => {
  if (!iso) return { text: "never", hours: Infinity };
  const h = (Date.now() - new Date(iso.endsWith("Z") || iso.includes("+") ? iso : iso + "Z").getTime()) / 36e5;
  return { hours: h, text: h < 1 ? "under an hour ago" : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago` };
};
const pretty = (s: string) => s.replace(/_/g, " ").replace(/\b(fx|ecb|osm)\b/gi, (m) => m.toUpperCase()).replace(/^./, (c) => c.toUpperCase());

export default function About() {
  const { data: trust, error } = useJSON<TrustFile>("trust.json");
  const { data: index } = useJSON<IndexFile>("index.json");
  const [tab, setTab] = useState<ATab>("pipeline");
  if (error) return <LoadError message={error} />;
  if (!trust) return <Loading label="Loading pipeline facts" />;
  const c = trust.counts, age = ago(index?.generated_at ?? trust.generated_at);
  const fresh: Tone = age.hours < 36 ? "ok" : age.hours < 24 * 8 ? "warn" : "bad";
  const er = trust.entity_resolution_eval?.[0] as Record<string, number | string> | undefined;
  const kpis: { k: string; v: string; icon: IconName }[] = [
    { k: "Places matched", v: compact.format(c.golden_places ?? 0), icon: "pin" },
    { k: "Destinations", v: nf.format(c.destinations ?? 0), icon: "compass" },
    { k: "Countries", v: nf.format(c.countries ?? 0), icon: "globe" },
    { k: "Verified sights", v: nf.format(c.highlights ?? 0), icon: "landmark" },
    { k: "Photos", v: nf.format((c.place_photos ?? 0) + (c.destination_photos ?? 0)), icon: "camera" },
  ];
  const tabs = [
    { key: "pipeline" as const, label: "Pipeline" },
    { key: "sources" as const, label: "Sources", count: trust.sources.length },
    { key: "quality" as const, label: "Data quality" },
    { key: "credits" as const, label: "Credits" },
  ];

  return (
    <div className="page-fit about">
      <div className="pg-head">
        <div><p className="eyebrow">How it's built</p><h1>Open data in, travel answers out</h1></div>
        <div className="ab-fresh"><StatusBadge tone={fresh} label={`Data updated ${age.text}`} /><span className="muted small0">Snapshot {fmtDate(index?.generated_at ?? trust.generated_at)}</span></div>
      </div>
      <div className="ab-kpis">
        {kpis.map((x, i) => (
          <motion.div key={x.k} className="kpi ab-kpi" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <span className="f-ic"><Icon name={x.icon} size={18} /></span><span><b>{x.v}</b><span className="k">{x.k}</span></span>
          </motion.div>
        ))}
      </div>
      <div className="tabbar-wrap"><Tabs id="about" tabs={tabs} active={tab} onChange={setTab} /></div>
      <section className="tabpanel ab-panel">
        <AnimatePresence mode="wait">
          <motion.div key={tab} className="tabfill" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
            {tab === "pipeline" && (
              <div className="ab-pipe">
                <ol className="ab-stages">
                  {STAGES.map((s, i) => (
                    <motion.li key={s.n} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * i }}>
                      <span className="ab-n">{s.n}</span><span className="f-ic"><Icon name={s.icon} size={18} /></span>
                      <b>{s.title}</b><p>{s.text}</p>
                      <span className="ab-tech">{s.tech.map((t) => <em key={t}>{t}</em>)}</span>
                      {i < STAGES.length - 1 && <span className="ab-arrow" aria-hidden="true"><Icon name="arrow" size={16} /></span>}
                    </motion.li>
                  ))}
                </ol>
                <div className="ab-layers">{LAYERS.map((l, i) => (
                  <motion.div key={l.name} className={`ab-layer ${l.cls}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.08 }}>
                    <b>{l.name}</b><p>{l.text}</p><span className="ab-tables">{l.tables.map((t) => <code key={t}>{t}</code>)}</span>
                  </motion.div>))}</div>
                <div className="ab-sched">{SCHEDULE.map((s) => <div key={s.k}><Icon name="days" size={15} /><b>{s.k}</b><span>{s.v}</span></div>)}</div>
              </div>
            )}
            {tab === "sources" && (
              <div className="panel fill ab-table">
                <table>
                  <thead><tr><th>Source</th><th>Feeds</th><th>Refresh</th><th>Licence</th><th>Status</th></tr></thead>
                  <tbody>{trust.sources.map((s) => {
                    const r = s as Record<string, string | string[]>;
                    const live = String(r.license_status) === "verified";
                    return (
                      <tr key={String(r.source_id)}>
                        <td>{r.url ? <a href={String(r.url)} target="_blank" rel="noreferrer">{String(r.source_name)}</a> : String(r.source_name)}</td>
                        <td>{(Array.isArray(r.feeds) ? r.feeds : []).map((f) => f.replace(/_/g, " ")).join(", ")}</td>
                        <td className="cap">{String(r.cadence)}</td>
                        <td>{String(r.license)}</td>
                        <td><StatusBadge tone={live ? "ok" : "warn"} label={live ? "Licence checked" : "Checking"} /></td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
            {tab === "quality" && (
              <div className="ab-quality">
                <div className="panel ab-er">
                  <h3 className="ph3">Place matching accuracy</h3>
                  {er ? <>
                    <div className="ab-er-big"><b>{Math.round(Number(er.precision_merges) * 100)}%</b><span>of merged places were judged correct</span></div>
                    <dl className="ab-dl">
                      <div><dt>Pairs reviewed</dt><dd>{nf.format(Number(er.labels))}</dd></div>
                      <div><dt>Accepted matches correct</dt><dd>{Math.round(Number(er.precision_accepts) * 100)}%</dd></div>
                      <div><dt>Recall, upper bound</dt><dd>{Math.round(Number(er.recall_upper_bound) * 100)}%</dd></div>
                      <div><dt>Unsure, left out</dt><dd>{nf.format(Number(er.unsure))}</dd></div>
                    </dl>
                    <p className="source">Sample {String(er.eval_set)} was judged by {String(er.labeller).startsWith("ai_judge") ? "an AI reviewer" : String(er.labeller)} on {fmtDate(String(er.computed_at))}. A human-labelled check is planned. The model only merges places when it is confident, so a few duplicates stay separate rather than wrong places being joined.</p>
                  </> : <p className="muted">No evaluation published yet.</p>}
                </div>
                <div className="panel ab-fr">
                  <h3 className="ph3">Freshness by feed</h3>
                  <ul>{[...trust.freshness].sort((a, b) => ago(a.last_run).hours - ago(b.last_run).hours).map((f) => {
                    const a = ago(f.last_run);
                    return (
                      <li key={f.source_id}><span>{pretty(f.source_id)}</span>
                        <span className={`ab-dot ${a.hours < 48 ? "ok" : a.hours < 240 ? "warn" : "bad"}`} aria-hidden="true" />
                        <em>{a.text}</em>{f.last_rows != null && <small>{nf.format(f.last_rows)} rows</small>}</li>
                    );
                  })}</ul>
                </div>
                <div className="panel ab-tests">
                  <h3 className="ph3">Checks on every build</h3>
                  <ul>{TESTS.map((t) => <li key={t}><Icon name="check" size={15} />{t}</li>)}</ul>
                  <p className="source">If any check fails, the export stops and the site keeps the last good snapshot.</p>
                </div>
              </div>
            )}
            {tab === "credits" && (
              <div className="ab-credits">
                <div className="panel ab-me">
                  <span className="soon-ic"><Icon name="compass" size={26} /></span>
                  <h3>Designed and built by Aakash Manandhar</h3>
                  <p className="muted">Data engineer working across lakehouse platforms, geospatial data and full-stack web apps. Odyssey is a portfolio project, built end to end: pipelines, models, serving and this interface.</p>
                  <div className="ab-stack"><span className="k">Built with</span>
                    <span>{STACK.map((t) => <em key={t}>{t}</em>)}</span></div>
                  <div className="ab-links">
                    <a className="btn" href="https://aakashmanandhar.tech/" target="_blank" rel="noreferrer">Portfolio <Icon name="arrow" size={15} /></a>
                    <a className="btn ghost" href="https://github.com/aakashmanandhar/odyssey-platform" target="_blank" rel="noreferrer">Source on GitHub</a>
                    <a className="btn ghost" href="https://www.linkedin.com/in/aakashmanandhar/" target="_blank" rel="noreferrer">LinkedIn</a>
                  </div>
                </div>
                <div className="panel ab-attr">
                  <h3 className="ph3">Data and photo credits</h3>
                  <dl>{ATTRIBUTION.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                  <p className="source">Travel advice is context, not authority: always check the official source before you travel.</p>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  );
}
