import { Link } from "react-router-dom";
import { OdysseyMark } from "../components/Logo";
import { Icon } from "../components/Icon";
import { useSearch } from "../components/Layout";

// "Not found" page for unknown addresses, destinations and countries.
export function Soon({ title, note }: { title: string; note: string }) {
  const { open } = useSearch();
  return (
    <div className="page-fit soon-fit">
      <section className="panel soon-card">
        <span className="soon-ic"><OdysseyMark size={30} /></span>
        <p className="eyebrow">Not found</p>
        <h1>{title}</h1>
        <p className="muted">{note}</p>
        <div className="soon-actions">
          <button className="btn" onClick={open}><Icon name="search" size={16} />Search destinations</button>
          <Link className="btn ghost" to="/">Back to home</Link>
        </div>
      </section>
    </div>
  );
}
