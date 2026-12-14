/**
 * Sticker designer: pick a shop and till, shape the look, issue (or restyle) the signed code, then print.
 * The preview is the exact SVG that prints. The design never touches the signed payload.
 */
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api";
import { go, href, setQuery, type Route } from "../App";
import { date, ugx } from "../format";
import {
  DEFAULT_DESIGN, HEADLINE_RE, NAME_RE, SIZES, STICKER_COLORS, TEMPLATES, downloadPng, downloadSvg, fileName, mmOf, stickerSvg,
  type StickerDesign, type StickerInput, type StickerSize, type StickerTemplate,
} from "../sticker";
import type { CodeItem, MerchantDetail, MerchantRow } from "../types";
import { ErrorNote, Search, Segmented, useDebounced, useLoad } from "../ui";
import { printSticker } from "./print";

interface Issued { id: string; payload: string; name: string; design: StickerDesign }

export function Designer({ route }: { route: Route }) {
  const merchantId = route.query.get("merchant");
  const tillId = route.query.get("till");
  const codeId = route.query.get("code");

  const merchant = useLoad(() => (merchantId ? api<MerchantDetail>("GET", `/v1/admin/merchants/${merchantId}`) : Promise.resolve(null)), [merchantId]);
  const live = useLoad(
    () => (merchantId ? api<CodeItem[]>("GET", `/v1/admin/codes?merchantId=${merchantId}&kind=static&state=issued&limit=50`) : Promise.resolve([] as CodeItem[])),
    [merchantId],
  );
  const m = merchant.data;
  const till = m?.tills.find((t) => t.id === tillId) ?? (m && m.tills.length === 1 ? m.tills[0] : undefined);
  const liveHere = live.data?.find((c) => c.till.id === till?.id) ?? null;
  const editing = codeId ? live.data?.find((c) => c.id === codeId) ?? null : null;

  const [design, setDesign] = useState<StickerDesign>(DEFAULT_DESIGN);
  const [name, setName] = useState("");
  const [issued, setIssued] = useState<Issued | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Start from the sticker being restyled, or from the till's live sticker so a replacement keeps its look.
  const seed = editing ?? liveHere;
  useEffect(() => {
    setIssued(null); setErr(null);
    setDesign(seed?.design ?? DEFAULT_DESIGN);
    setName(editing?.name ?? (till ? `Till ${till.label} sticker` : ""));
    // Keyed on the till and the code only: reloading the live list after issuing must not reset the result.
  }, [till?.id, codeId, !!live.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof StickerDesign>(k: K, v: StickerDesign[K]) => setDesign((d) => ({ ...d, [k]: v }));
  const headlineErr = !design.headline.trim() ? "Write a few words, like “Scan to pay”." : !HEADLINE_RE.test(design.headline) ? "Use letters, numbers, spaces and . , ' ! & ? - only." : null;
  const nameErr = !name.trim() ? "Give the sticker a name." : !NAME_RE.test(name) ? "Use letters, numbers, spaces and . , ' & ( ) # / - only." : null;

  const input: StickerInput | null = m && till
    ? { design, shop: m.name, merchantCode: m.code, till: till.label, payload: issued?.payload ?? editing?.payload ?? null }
    : null;
  const preview = useMemo(() => (input ? stickerSvg(input) : null), [input?.design, input?.shop, input?.till, input?.payload]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!till) return;
    setBusy(true); setErr(null);
    const body = { name: name.trim(), design: { ...design, headline: design.headline.trim() } };
    try {
      if (editing) {
        await api("PATCH", `/v1/admin/codes/${editing.id}`, body);
        setIssued({ id: editing.id, payload: editing.payload!, name: body.name, design: body.design });
      } else {
        const r = await api<Issued>("POST", `/v1/admin/tills/${till.id}/codes/static`, body);
        setIssued(r);
      }
      live.reload();
    } catch (e) { setErr(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const sizeMm = mmOf(design.size);
  const heightMm = preview ? Math.round((sizeMm * preview.height) / 100) : 0;

  return (
    <div className="view">
      <header className="view-head">
        <div>
          <h1>{editing ? "Change the look" : "New sticker"}</h1>
          <p className="view-sub">{editing ? "Same signed code, new design. Reprint it when you are ready." : "Issue a signed printed QR code for a shop's till."}</p>
        </div>
      </header>

      <div className="designer">
        <div className="designer-controls">
          <section className="panel step" aria-labelledby="step-shop">
            <h2 id="step-shop" className="panel-title">Shop</h2>
            {m ? (
              <div className="picked">
                <div><p className="cell-main">{m.name}</p><p className="cell-sub data">{m.code}</p></div>
                {!editing && <button type="button" className="link-btn" onClick={() => go("/design")}>Change</button>}
              </div>
            ) : merchantId && merchant.loading ? <div className="skeleton skeleton-line" /> : <MerchantPicker onPick={(id) => setQuery(route, { merchant: id, till: null, code: null })} />}
            {m && m.status !== "active" && <p className="field-err">This shop is not active, so it cannot get a sticker. Verify or reactivate it first.</p>}
          </section>

          {m && m.status === "active" && (
            <section className="panel step" aria-labelledby="step-till">
              <h2 id="step-till" className="panel-title">Till</h2>
              {m.tills.length === 0 ? <p className="muted">This shop has no till yet.</p> : m.tills.length > 1 && !editing ? (
                <Segmented label="Till" value={till?.id ?? ""} options={m.tills.map((t) => ({ id: t.id, name: `Till ${t.label}` }))} onChange={(v) => setQuery(route, { till: v })} />
              ) : till && <p className="cell-main">Till {till.label} <span className="cell-sub-inline">{[till.area, till.city].filter(Boolean).join(", ")}</span></p>}
              {till && !editing && (liveHere
                ? <p className="note note-warn">Till {till.label} has a live sticker, issued {date(liveHere.createdAt)}, with {ugx(liveHere.payments.total)} received. Issuing a new one withdraws it straight away.</p>
                : <p className="muted">No live sticker on this till.</p>)}
            </section>
          )}

          {input && (
            <section className="panel step" aria-labelledby="step-look">
              <h2 id="step-look" className="panel-title">Look</h2>
              <div className="control">
                <span className="input-label">Style</span>
                <Segmented label="Style" value={design.template} options={TEMPLATES} onChange={(v: StickerTemplate) => set("template", v)} />
              </div>
              <div className="control">
                <span className="input-label" id="colour-l">Colour</span>
                <div className="swatches" role="radiogroup" aria-labelledby="colour-l">
                  {STICKER_COLORS.map((c) => (
                    <button key={c.id} type="button" role="radio" aria-checked={design.color === c.id} aria-label={c.name} className="swatch-btn" style={{ ["--c" as string]: c.hex }} onClick={() => set("color", c.id)}>
                      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5.5 10.5 3 3 6-7" /></svg>
                    </button>
                  ))}
                </div>
              </div>
              <label className="control">
                <span className="input-label">Headline <span className="counter">{28 - design.headline.length}</span></span>
                <input className="input" value={design.headline} maxLength={28} onChange={(e) => set("headline", e.target.value)} aria-invalid={!!headlineErr} />
                {headlineErr && <span className="field-err">{headlineErr}</span>}
              </label>
              <label className="switch-row">
                <span>Show the till number</span>
                <input type="checkbox" role="switch" checked={design.showTill} onChange={(e) => set("showTill", e.target.checked)} />
                <span className="switch-ui" aria-hidden="true" />
              </label>
              <div className="control">
                <span className="input-label">Print size</span>
                <Segmented label="Print size" value={design.size} options={SIZES.map((s) => ({ id: s.id, name: `${s.name} ${s.mm / 10} cm` }))} onChange={(v: StickerSize) => set("size", v)} />
              </div>
              <label className="control">
                <span className="input-label">Sticker name</span>
                <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-invalid={!!nameErr} />
                {nameErr ? <span className="field-err">{nameErr}</span> : <span className="hint">Shown in the QR codes list and the merchant's app.</span>}
              </label>
            </section>
          )}
        </div>

        <div className="designer-stage" aria-live="polite">
          {preview && input ? (
            <>
              <div className={`stage-sticker${issued || editing ? "" : " stage-preview"}`} dangerouslySetInnerHTML={{ __html: preview.svg }} />
              <p className="stage-meta">
                {issued ? "Signed and live." : editing ? "Live code, new look." : "Preview. The signed code is made when you issue."} Prints at {sizeMm / 10} × {heightMm / 10} cm.
              </p>
              <p className="stage-safety">The line telling customers to check the shop name is always printed and cannot be edited.</p>

              {err && <ErrorNote>{err}</ErrorNote>}
              {issued ? (
                <div className="stage-actions">
                  <p className="note note-ok">{editing ? "New look saved. The code itself did not change." : `Sticker issued for Till ${till!.label}.`}</p>
                  <div className="btn-row">
                    <button type="button" className="btn-primary" onClick={() => printSticker(input)}>Print</button>
                    <button type="button" className="btn-quiet" onClick={() => downloadPng(input, fileName(m!.code, till!.label))}>PNG</button>
                    <button type="button" className="btn-quiet" onClick={() => downloadSvg(input, fileName(m!.code, till!.label))}>SVG</button>
                  </div>
                  <div className="btn-row">
                    <a className="chev" href={href("/codes", { open: issued.id })}>See it in QR codes</a>
                    <button type="button" className="link-btn" onClick={() => { setIssued(null); go("/design"); }}>Design another</button>
                  </div>
                </div>
              ) : (
                <div className="stage-actions">
                  <button type="button" className={liveHere && !editing ? "btn-danger" : "btn-primary"} disabled={busy || !!headlineErr || !!nameErr || !till} onClick={submit}>
                    {busy ? "Working…" : editing ? "Save the look" : liveHere ? "Withdraw old and issue" : "Issue sticker"}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="stage-empty">
              <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2" /><rect x="27" y="8" width="13" height="13" rx="2" /><rect x="8" y="27" width="13" height="13" rx="2" /><path d="M27 27h6v6M40 27v.01M27 40h.01M33 40h7v-7" /></svg>
              <p>{m ? (m.tills.length ? "Choose a till to see the sticker." : "This shop has no till.") : "Choose a shop to start. The sticker appears here as it will print."}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MerchantPicker({ onPick }: { onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim());
  const { data, error } = useLoad(() => api<MerchantRow[]>("GET", `/v1/admin/merchants?status=active&limit=8${dq ? `&q=${encodeURIComponent(dq)}` : ""}`), [dq]);
  return (
    <div className="picker">
      <Search value={q} onChange={setQ} placeholder="Find an active shop by name or code" />
      {error && <ErrorNote>{error}</ErrorNote>}
      <ul className="picker-list">
        {data?.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => onPick(m.id)}>
              <span><span className="cell-main">{m.name}</span><span className="cell-sub data">{m.code}</span></span>
              <span className={`dot-label${m.hasSticker ? " dot-ok" : ""}`}>{m.hasSticker ? "Has sticker" : "No sticker"}</span>
            </button>
          </li>
        ))}
        {data && data.length === 0 && <li className="muted picker-none">No active shop matches.</li>}
      </ul>
    </div>
  );
}
