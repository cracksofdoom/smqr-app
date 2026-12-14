import { api } from "../api";
import { href } from "../App";
import { kampalaDay, num, ugx, when } from "../format";
import type { Overview as O } from "../types";
import { DayBars, ErrorNote, Pill, useLoad } from "../ui";

const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Kampala", weekday: "long", day: "numeric", month: "long" });

export function Overview() {
  const { data: o, error, reload } = useLoad(() => api<O>("GET", "/v1/admin/overview"), []);

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1>Overview</h1>
          <p className="view-sub">{today.format(new Date())}, Kampala time</p>
        </div>
        <button type="button" className="btn-quiet" onClick={reload}>Refresh</button>
      </header>
      {error && <ErrorNote onRetry={reload}>{error}</ErrorNote>}

      <section className="panel" aria-labelledby="money-h">
        <div className="panel-head">
          <h2 id="money-h">Money settled, last 14 days</h2>
          {o && (
            <p className="panel-meta">
              <span><strong className="data">{ugx(o.today.total)}</strong> today from {num(o.today.count)} {o.today.count === 1 ? "payment" : "payments"}</span>
              <span><strong className="data">{ugx(o.week.total)}</strong> in 7 days</span>
            </p>
          )}
        </div>
        {o ? <DayBars series={o.series} label="Settled payments per day, last 14 days" /> : <div className="skeleton skeleton-chart" />}
      </section>

      <div className="split">
        <section className="panel" aria-labelledby="attn-h">
          <h2 id="attn-h" className="panel-title">Needs attention</h2>
          {o ? (
            <ul className="rows">
              <AttentionRow n={o.pendingMerchants} one="merchant waiting for verification" many="merchants waiting for verification" to={href("/merchants", { status: "pending" })} />
              <AttentionRow n={o.openReports} one="open fraud report" many="open fraud reports" to={href("/payments", { status: "held" })} tone="bad" />
              <AttentionRow n={o.inFlight} one="payment waiting for a PIN" many="payments waiting for a PIN" to={href("/payments", { status: "pending" })} />
            </ul>
          ) : <div className="skeleton skeleton-block" />}
        </section>
        <section className="panel" aria-labelledby="net-h">
          <h2 id="net-h" className="panel-title">The network</h2>
          {o ? (
            <dl className="facts">
              <div><dt>Active merchants</dt><dd className="data">{num(o.activeMerchants)}</dd></div>
              <div><dt>Live printed stickers</dt><dd className="data">{num(o.liveStickers)}</dd></div>
              <div><dt>Customers who paid, 30 days</dt><dd className="data">{num(o.activeCustomers)}</dd></div>
            </dl>
          ) : <div className="skeleton skeleton-block" />}
        </section>
      </div>

      <section className="panel panel-flush" aria-labelledby="recent-h">
        <div className="panel-head panel-pad">
          <h2 id="recent-h" className="panel-title">Latest payments</h2>
          <a className="chev" href={href("/payments")}>All payments</a>
        </div>
        {o && o.recent.length === 0 ? <p className="panel-pad muted">No payments yet. They appear here the moment a customer pays.</p> : (
          <table className="table">
            <thead><tr><th>Time</th><th>Shop</th><th className="hide-sm">Payer</th><th className="num">Amount</th><th>Status</th></tr></thead>
            <tbody>
              {o?.recent.map((p) => (
                <tr key={p.id} className="row-link" onClick={() => (location.hash = href("/payments", { open: p.id }))}>
                  <td className="nowrap">{kampalaDay(new Date(p.createdAt)) === kampalaDay(new Date()) ? when(p.createdAt).replace("Today ", "") : when(p.createdAt)}</td>
                  <td><a href={href("/payments", { open: p.id })} onClick={(e) => e.stopPropagation()}>{p.merchant.name}</a></td>
                  <td className="hide-sm">{p.payer.name ?? p.payer.phone}</td>
                  <td className="num data">{ugx(p.amount)}</td>
                  <td><Pill status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function AttentionRow({ n, one, many, to, tone }: { n: number; one: string; many: string; to: string; tone?: "bad" }) {
  return (
    <li>
      <a className={`row-nav${n === 0 ? " row-nav-clear" : ""}`} href={to}>
        <span className={`count${n > 0 && tone === "bad" ? " count-bad" : n > 0 ? " count-warn" : ""}`}>{num(n)}</span>
        <span className="row-nav-text">{n === 1 ? one : many}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true" className="chev-icon"><path d="m8 5 5 5-5 5" /></svg>
      </a>
    </li>
  );
}
