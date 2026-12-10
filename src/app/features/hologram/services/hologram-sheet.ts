import type { HaLine, HaPatrak } from './hologram-account.service';

/**
 * होलोग्राम खपत पत्रक – one design for CL (Plain / Masala) and FL (Spirit / Malt).
 * Used on screen (app-hologram-account-sheet), in print and in the PDF.
 *
 *   1. होलोग्राम लेखा सारांश – where every hologram went:
 *        बिना चस्पा:      प्रारंभिक + प्राप्त − बोतलों पर चस्पा किए − नष्ट = अंतिम स्कंध
 *        बोतलों पर चस्पा: प्रारंभिक + बोतलों पर चस्पा किए − मदिरा प्रदाय − नष्ट = अंतिम स्कंध (not yet supplied)
 *   2. Table per label and bottle category (Nip / Pint / Quart / Magnum / Can), योग and महायोग.
 *   3. Serial numbers received / damaged, days with no entry.
 */
export const HOLO_SHEET_CSS = `
.hs2 { color: #000; background: #fff; font-family: 'Noto Sans Devanagari', 'Mangal', Arial, sans-serif; }
.hs2 .hs2-h { text-align: center; margin-bottom: 10px; }
.hs2 .hs2-h .t1 { font-size: 13px; text-decoration: underline; margin: 0; }
.hs2 .hs2-h .t2 { font-size: 18px; font-weight: 700; margin: 2px 0 0; }
.hs2 .hs2-h .t3 { font-size: 13px; margin: 2px 0 0; }
.hs2 .hs2-h .t4 { font-size: 14px; font-weight: 600; margin: 4px 0 0; }
.hs2 .hs2-sec { font-size: 13px; font-weight: 700; margin: 12px 0 6px; }
.hs2 .hs2-flow { display: flex; gap: 10px; flex-wrap: wrap; }
.hs2 .hs2-box { flex: 1 1 300px; border: 1px solid #000; }
.hs2 .hs2-box .bh { font-weight: 700; font-size: 12.5px; padding: 5px 8px; border-bottom: 1px solid #000; background: #f1f5f9; }
.hs2 .hs2-box table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.hs2 .hs2-box td { padding: 4px 8px; border-bottom: 1px dashed #cbd5e1; }
.hs2 .hs2-box td.op { width: 22px; text-align: center; font-weight: 700; }
.hs2 .hs2-box td.v { text-align: right; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
.hs2 .hs2-box tr.res td { border-bottom: 0; border-top: 1px solid #000; font-weight: 700; background: #f8fafc; }
.hs2 .hs2-box .hint { font-weight: 400; font-size: 11px; color: #475569; }
.hs2 .hs2-total { margin-top: 8px; font-size: 12.5px; border: 1px solid #000; padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; }
.hs2 .hs2-total b { font-variant-numeric: tabular-nums; }
.hs2 .ok { color: #166534; font-weight: 700; } .hs2 .bad { color: #b91c1c; font-weight: 700; }
.hs2 .hs2-wrap { overflow-x: auto; }
.hs2 table.hs2-t { width: 100%; min-width: 960px; border-collapse: collapse; font-size: 12px; }
.hs2 table.hs2-t th, .hs2 table.hs2-t td { border: 1px solid #000; padding: 4px 6px; vertical-align: middle; }
.hs2 table.hs2-t th { text-align: center; font-weight: 600; background: #f1f5f9; font-size: 11.5px; }
.hs2 table.hs2-t th small { display: block; font-weight: 400; font-size: 10px; color: #475569; margin-top: 2px; line-height: 1.25; }
.hs2 table.hs2-t td { text-align: right; font-variant-numeric: tabular-nums; }
.hs2 table.hs2-t td.lbl { text-align: center; font-weight: 700; width: 90px; }
.hs2 table.hs2-t td.sz { text-align: left; font-weight: 600; }
.hs2 table.hs2-t td.na { text-align: center; color: #64748b; }
.hs2 table.hs2-t tr.yog td { font-weight: 700; background: #f8fafc; }
.hs2 table.hs2-t tr.maha td { font-weight: 700; font-size: 12.5px; background: #e2e8f0; }
.hs2 .hs2-note { font-size: 12px; margin-top: 6px; }
@media print {
  .hs2 .hs2-box .bh, .hs2 table.hs2-t th, .hs2 table.hs2-t tr.yog td, .hs2 table.hs2-t tr.maha td, .hs2 .hs2-box tr.res td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;

const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
/** Indian grouping (15,73,444); 0 → "-". */
const I = (n: any): string => {
  const v = Math.round(Number(n) || 0);
  if (!v) return '-';
  const x = String(Math.abs(v)), last3 = x.slice(-3), rest = x.slice(0, -3);
  return (v < 0 ? '-' : '') + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3;
};
const dmy = (s?: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const isCl = (t?: number | null) => t === 3 || t === 4;
const sumL = (p: HaPatrak, k: keyof HaLine) => p.Lines.reduce((s, l) => s + (Number(l[k]) || 0), 0);

/** Totals of one label (CL keeps unaffixed per size, FL as one number). */
export interface HoloTotals {
  openAff: number; openUn: number; received: number; affixed: number; dispatched: number;
  dmgAff: number; dmgUn: number; closeAff: number; closeUn: number;
}
export function holoTotals(p: HaPatrak): HoloTotals {
  const size = p.SizeWise ?? isCl(p.EALTypeId);
  return {
    openAff: sumL(p, 'OpeningAffixed'),
    openUn: size ? sumL(p, 'OpeningUnaffixed') : Number(p.OpeningUnaffixed) || 0,
    received: Number(p.Received) || 0,
    affixed: sumL(p, 'Affixed'),
    dispatched: sumL(p, 'Dispatched'),
    dmgAff: sumL(p, 'Damaged'),
    dmgUn: size ? sumL(p, 'DamagedUnaffixed') : Number(p.DamagedUnaffixed) || 0,
    closeAff: sumL(p, 'ClosingAffixed'),
    closeUn: size ? sumL(p, 'ClosingUnaffixed') : Number(p.ClosingUnaffixed) || 0,
  };
}
export function addTotals(list: HoloTotals[]): HoloTotals {
  const z: HoloTotals = { openAff: 0, openUn: 0, received: 0, affixed: 0, dispatched: 0, dmgAff: 0, dmgUn: 0, closeAff: 0, closeUn: 0 };
  for (const t of list) for (const k of Object.keys(z) as (keyof HoloTotals)[]) z[k] += t[k];
  return z;
}

/** CL first Masala then Plain; FL Spirit then Malt. */
function order(ps: HaPatrak[]): HaPatrak[] {
  return [...ps].sort((a, b) => isCl(a.EALTypeId) ? (b.EALTypeId || 0) - (a.EALTypeId || 0) : (a.EALTypeId || 0) - (b.EALTypeId || 0));
}

function head(ps: HaPatrak[]): string {
  const p = ps.find(x => x.SupplierName) || ps[0];
  const kind = isCl(p.EALTypeId) ? 'देशी मदिरा' : 'विदेशी मदिरा';
  const from = dmy(p.From), to = dmy(p.To);
  return `<div class="hs2-h">
<p class="t1">होलोग्राम खपत पत्रक – ${kind}</p>
<p class="t2">${esc(p.SupplierName || '')}</p>
${p.SupplierAddress ? `<p class="t3">${esc(p.SupplierAddress)}</p>` : ''}
${p.UnitName ? `<p class="t3">बॉटलिंग इकाई: ${esc(p.UnitName)}${p.UnitAddress ? ', ' + esc(p.UnitAddress) : ''}</p>` : ''}
<p class="t4">${from === to ? `दिनांक ${from}` : `दिनांक ${from} से ${to} तक`}</p></div>`;
}

function flow(t: HoloTotals): string {
  const total = t.openAff + t.openUn + t.received;
  const left = total - t.dispatched - t.dmgAff - t.dmgUn;
  const okUn = t.openUn + t.received - t.affixed - t.dmgUn === t.closeUn;
  const okAff = t.openAff + t.affixed - t.dispatched - t.dmgAff === t.closeAff;
  const okAll = left === t.closeAff + t.closeUn;
  const row = (op: string, label: string, v: number, hint = '') =>
    `<tr><td class="op">${op}</td><td>${label}${hint ? ` <span class="hint">${hint}</span>` : ''}</td><td class="v">${I(v)}</td></tr>`;
  return `<div class="hs2-sec">1. होलोग्राम लेखा सारांश</div>
<div class="hs2-flow">
  <div class="hs2-box"><div class="bh">(क) बिना चस्पा होलोग्राम का लेखा</div><table>
    ${row('', 'प्रारंभिक स्कंध', t.openUn)}
    ${row('+', 'अवधि में प्राप्त होलोग्राम', t.received)}
    ${row('−', 'बोतलों पर चस्पा किए गए होलोग्राम', t.affixed)}
    ${row('−', 'विकृत एवं नष्ट होलोग्राम', t.dmgUn)}
    <tr class="res"><td class="op">=</td><td>अंतिम स्कंध <span class="${okUn ? 'ok' : 'bad'}">${okUn ? '✓' : '✗'}</span></td><td class="v">${I(t.closeUn)}</td></tr>
  </table></div>
  <div class="hs2-box"><div class="bh">(ख) बोतलों पर चस्पा होलोग्राम का लेखा</div><table>
    ${row('', 'प्रारंभिक स्कंध', t.openAff)}
    ${row('+', 'बोतलों पर चस्पा किए गए होलोग्राम', t.affixed)}
    ${row('−', 'होलोग्राम युक्त मदिरा का प्रदाय', t.dispatched)}
    ${row('−', 'विकृत एवं नष्ट होलोग्राम', t.dmgAff)}
    <tr class="res"><td class="op">=</td><td>अंतिम स्कंध <span class="${okAff ? 'ok' : 'bad'}">${okAff ? '✓' : '✗'}</span></td><td class="v">${I(t.closeAff)}</td></tr>
  </table></div>
</div>
<div class="hs2-total">
  <span>होलोग्राम का कुल योग <b>${I(total)}</b></span>
  <span>− मदिरा का प्रदाय <b>${I(t.dispatched)}</b></span>
  <span>− विकृत एवं नष्ट <b>${I(t.dmgAff + t.dmgUn)}</b></span>
  <span>= अंतिम स्कंध <b>${I(left)}</b> (बोतलों पर चस्पा ${I(t.closeAff)} + बिना चस्पा ${I(t.closeUn)})</span>
  <span class="${okAll ? 'ok' : 'bad'}">${okAll ? '✓ लेखा का मिलान सही है' : '✗ लेखा के मिलान में अंतर है'}</span>
</div>`;
}

function table(ps: HaPatrak[]): string {
  let body = '';
  const all: HoloTotals[] = [];
  for (const p of ps) {
    const size = p.SizeWise ?? isCl(p.EALTypeId);
    const t = holoTotals(p); all.push(t);
    const name = esc(p.EALTypeName || '');
    const n = p.Lines.length;
    const un = (v: any) => size ? `<td>${I(v)}</td>` : '<td class="na">·</td>';
    p.Lines.forEach((l, i) => {
      body += `<tr>${i === 0 ? `<td rowspan="${n + 1}" class="lbl">${name}</td>` : ''}<td class="sz">${esc(l.PackSizeType)}</td>
<td>${I(l.OpeningAffixed)}</td>${un(l.OpeningUnaffixed)}${un(l.ReceivedQty)}<td>${I(l.Affixed)}</td><td>${I(l.Dispatched)}</td>
<td>${I(l.Damaged)}</td>${un(l.DamagedUnaffixed)}<td>${I(l.ClosingAffixed)}</td>${un(l.ClosingUnaffixed)}</tr>`;
    });
    body += `<tr class="yog"><td class="sz">योग</td><td>${I(t.openAff)}</td><td>${I(t.openUn)}</td><td>${I(t.received)}</td><td>${I(t.affixed)}</td>
<td>${I(t.dispatched)}</td><td>${I(t.dmgAff)}</td><td>${I(t.dmgUn)}</td><td>${I(t.closeAff)}</td><td>${I(t.closeUn)}</td></tr>`;
  }
  if (ps.length > 1) {
    const m = addTotals(all);
    body += `<tr class="maha"><td colspan="2" style="text-align:center">महायोग</td><td>${I(m.openAff)}</td><td>${I(m.openUn)}</td><td>${I(m.received)}</td>
<td>${I(m.affixed)}</td><td>${I(m.dispatched)}</td><td>${I(m.dmgAff)}</td><td>${I(m.dmgUn)}</td><td>${I(m.closeAff)}</td><td>${I(m.closeUn)}</td></tr>`;
  }
  return `<div class="hs2-sec">2. EAL प्रकारवार एवं बोतल प्रकारवार विवरण (संख्या नग में)</div>
<div class="hs2-wrap"><table class="hs2-t"><thead>
<tr><th rowspan="2">EAL प्रकार</th><th rowspan="2">बोतल का<br>प्रकार</th><th colspan="2">प्रारंभिक स्कंध<small>अवधि के प्रारंभ में उपलब्ध</small></th><th rowspan="2">अवधि में प्राप्त<br>होलोग्राम<small>इकाई में प्राप्त (सिस्टम से)</small></th>
<th rowspan="2">बोतलों पर चस्पा<br>किए गए<small>अवधि में बोतलों पर लगाए गए</small></th><th rowspan="2">होलोग्राम युक्त<br>मदिरा का प्रदाय<small>होलोग्राम लगी बोतलें जो इकाई से भेजी गईं</small></th><th colspan="2">विकृत एवं नष्ट<small>क्षतिग्रस्त / नष्ट होलोग्राम</small></th><th colspan="2">अंतिम स्कंध<small>अवधि के अंत में शेष</small></th></tr>
<tr><th>बोतल पर<br>चस्पा</th><th>बिना<br>चस्पा</th><th>बोतलों पर<br>चस्पा</th><th>बिना<br>चस्पा</th><th>बोतलों पर चस्पा<small>प्रदाय नहीं हुआ</small></th><th>बिना<br>चस्पा</th></tr>
</thead><tbody>${body}</tbody></table></div>
`;
}

function notes(ps: HaPatrak[]): string {
  const out: string[] = [];
  for (const p of ps) {
    const name = esc(p.EALTypeName || '');
    const rng = (p.ReceivedRanges || []).map(r => `${esc(r.Start)} – ${esc(r.End)} (${I(r.Qty)})${r.AppNo ? ' · ' + esc(r.AppNo) : ''}`);
    if (rng.length) out.push(`<div class="hs2-note"><b>${name} – प्राप्त होलोग्राम के सिरियल क्रमांक:</b> ${rng.join('; ')}</div>`);
    if (p.DamagedSerials) out.push(`<div class="hs2-note"><b>${name} – विकृत एवं नष्ट होलोग्राम के सिरियल क्रमांक:</b> ${esc(p.DamagedSerials)}</div>`);
    const miss = (p.Days || []).filter(d => d.Missing || d.IsNoEntry);
    if (miss.length) out.push(`<div class="hs2-note"><b>${name} – प्रविष्टि रहित दिवस:</b> ${miss.map(d => `${dmy(d.Date)} – ${d.Missing ? 'कारण अंकित नहीं' : esc(d.Remark || '')}`).join('; ')}</div>`);
  }
  return out.length ? `<div class="hs2-sec">3. अन्य विवरण</div>${out.join('')}` : '';
}

/** The whole पत्रक as HTML (screen, print and PDF use the same). */
export function holoSheetHtml(psIn: HaPatrak[]): string {
  const ps = order((psIn || []).filter(Boolean));
  if (!ps.length) return '';
  const other = notes(ps);
  return `<div class="hs2">${head(ps)}${flow(addTotals(ps.map(holoTotals)))}${table(ps)}${other}</div>`;
}

/** Opens the print dialog (A4 landscape) – "Save as PDF" also works from here. */
export function printHoloSheet(ps: HaPatrak[]): void {
  const html = holoSheetHtml(ps);
  if (!html) return;
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.open();
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>होलोग्राम खपत पत्रक</title>
<style>body{margin:16px}${HOLO_SHEET_CSS}
@page{size:A4 landscape;margin:0}@media print{body{margin:0;padding:9mm 11mm}.hs2 .hs2-wrap{overflow:visible}.hs2 table.hs2-t{min-width:0}}</style></head>
<body>${html}<script>window.onload=function(){window.print();}</script></body></html>`);
  w.document.close();
}
