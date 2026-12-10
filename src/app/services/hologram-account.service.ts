import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface HaPack { PackSizeId: number; PackSizeType: string; NoOfBottles?: number; }
export interface HaType { EALTypeId: number; Name: string; LabelName?: string | null; SizeWise?: boolean; PackSizes: HaPack[]; }
export interface HaUnit { UnitId: number; UnitName: string; }
export interface HaContext {
  Installed: boolean; SupplierId?: number; SupplierName?: string; CanVerify?: boolean;
  Units?: HaUnit[]; Types?: HaType[];
}
export interface HaRange { AppNo?: string; IssueDate?: string; Start: number; End: number; Qty: number; }
export interface HaPrepare {
  OpeningLocked: boolean; PrevAccountId?: number; PrevPeriodTo?: string;
  OpeningUnaffixed: number; Received: number; ReceivedRanges: HaRange[];
  Lines: { PackSizeId: number; PackSizeType: string; OpeningAffixed: number }[];
}
export interface HaLine {
  PackSizeId: number; PackSizeType: string;
  OpeningAffixed: number; Affixed: number; Dispatched: number; Damaged: number; ClosingAffixed: number;
  /** CL only: unaffixed per size */
  OpeningUnaffixed?: number; ReceivedQty?: number; DamagedUnaffixed?: number; ClosingUnaffixed?: number;
}
export interface HaAccount {
  AccountId: number; SupplierId: number; SupplierName?: string; BottlingUnitId?: number; BottlingUnitName?: string;
  EALTypeId: number; EALTypeName?: string; PeriodFrom: string; PeriodTo: string;
  OpeningAffixed: number; OpeningUnaffixed: number; Received: number; Total: number;
  Dispatched: number; Damaged: number; DamagedUnaffixed: number; DamagedSerials?: string;
  ClosingAffixed: number; ClosingUnaffixed: number; OpeningLocked: boolean;
  Status: number; StatusName: string; Remark?: string; OfficerRemark?: string;
  SubmittedDate?: string; VerifiedDate?: string; VerifiedByName?: string; IsNoEntry?: boolean;
}
export interface HaDetail {
  Account: HaAccount; Lines: HaLine[]; ReceivedRanges: HaRange[];
  History: { ActionCode: string; Remarks?: string; ActionDate: string; ByName?: string }[];
  CanVerify: boolean;
}

/** Daily form: one date – opening, labels received that day, saved entry, days left out. */
export interface HaDay {
  Date: string; Message: string; Editable: boolean;
  OpeningLocked: boolean; SizeWise?: boolean; OpeningUnaffixed: number; Received: number; ReceivedRanges: HaRange[];
  MissedDates: string[]; LastDate?: string; NextDate?: string;
  Existing?: { AccountId: number; Status: number; Remark?: string; OfficerRemark?: string; DamagedUnaffixed: number; DamagedSerials?: string; IsNoEntry?: boolean } | null;
  Lines: { PackSizeId: number; PackSizeType: string; OpeningAffixed: number; Affixed: number; Dispatched: number; Damaged: number;
    OpeningUnaffixed?: number; ReceivedQty?: number; DamagedUnaffixed?: number }[];
}
export interface HaDayRow {
  Date: string; Missing: boolean; AccountId?: number; Status?: number; IsNoEntry?: boolean; Period?: boolean;
  OpeningAffixed?: number; OpeningUnaffixed?: number;
  Received?: number; Affixed?: number; Dispatched?: number; Damaged?: number; ClosingAffixed?: number; ClosingUnaffixed?: number;
  Remark?: string; OfficerRemark?: string;
}
/** होलोग्राम खपत पत्रक – the paper sheet for a date range (or one day). */
export interface HaPatrak {
  SupplierId?: number; SupplierName?: string; SupplierAddress?: string; UnitId?: number; UnitName?: string; UnitAddress?: string;
  EALTypeId?: number; EALTypeName?: string; LabelName?: string | null; SizeWise?: boolean; From: string; To: string;
  OpeningUnaffixed: number; Received: number; ReceivedRanges: HaRange[];
  DamagedUnaffixed: number; DamagedSerials?: string; ClosingUnaffixed: number;
  Lines: HaLine[]; Days?: HaDayRow[]; MissingDays?: number; AllVerified?: boolean;
}

/** Hologram Account – bottling unit's hologram account (api/HologramAccount). */
@Injectable({ providedIn: 'root' })
export class HologramAccountService {
  private readonly base = `${environment.apiBaseUrl}/HologramAccount`;

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private get h(): { headers: HttpHeaders } {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }) };
  }

  context(): Observable<HaContext> { return this.http.get<HaContext>(`${this.base}/context`, this.h); }
  prepare(q: { ealTypeId: number; from: string; to: string; unitId?: number | null; accountId?: number | null }): Observable<HaPrepare> {
    const p: string[] = [`ealTypeId=${q.ealTypeId}`, `from=${q.from}`, `to=${q.to}`];
    if (q.unitId) p.push(`unitId=${q.unitId}`);
    if (q.accountId) p.push(`accountId=${q.accountId}`);
    return this.http.get<HaPrepare>(`${this.base}/prepare?${p.join('&')}`, this.h);
  }
  my(): Observable<HaAccount[]> { return this.http.get<HaAccount[]>(`${this.base}/my`, this.h); }
  save(body: any): Observable<any> { return this.http.post(`${this.base}/save`, body, this.h); }
  deleteDraft(id: number): Observable<any> { return this.http.delete(`${this.base}/${id}`, this.h); }
  detail(id: number): Observable<HaDetail> { return this.http.get<HaDetail>(`${this.base}/${id}`, this.h); }
  day(q: { ealTypeId: number; date: string; unitId?: number | null }): Observable<HaDay> {
    return this.http.get<HaDay>(`${this.base}/day?ealTypeId=${q.ealTypeId}&date=${q.date}${q.unitId ? '&unitId=' + q.unitId : ''}`, this.h);
  }
  saveDay(body: any): Observable<any> { return this.http.post(`${this.base}/day`, body, this.h); }
  patrak(q: { ealTypeId: number; from: string; to: string; unitId?: number | null; supplierId?: number | null }): Observable<HaPatrak> {
    const p: string[] = [`ealTypeId=${q.ealTypeId}`, `from=${q.from}`, `to=${q.to}`];
    if (q.unitId) p.push(`unitId=${q.unitId}`);
    if (q.supplierId) p.push(`supplierId=${q.supplierId}`);
    return this.http.get<HaPatrak>(`${this.base}/patrak?${p.join('&')}`, this.h);
  }
  queue(status: string): Observable<HaAccount[]> { return this.http.get<HaAccount[]>(`${this.base}/queue?status=${status}`, this.h); }
  action(id: number, action: 'VERIFY' | 'RETURN', remark: string): Observable<any> {
    return this.http.post(`${this.base}/${id}/action`, { Action: action, Remark: remark }, this.h);
  }

  // ------------------------------------------------------------------ helpers
  static statusHi(s: number): string {
    return ['प्रारूप', 'सत्यापन हेतु प्रस्तुत', 'सत्यापित', 'सुधार हेतु लौटाया गया'][s] ?? '';
  }
  static actionHi(c: string): string {
    return ({ SAVED: 'प्रारूप सहेजा', SUBMITTED: 'प्रस्तुत', UPDATED: 'संशोधित', NO_ENTRY: 'प्रविष्टि नहीं – कारण दर्ज', RESUBMITTED: 'पुनः प्रस्तुत', VERIFIED: 'सत्यापित', RETURNED: 'सुधार हेतु लौटाया' } as any)[c] || c;
  }
  /** "750ml" → "Qts. (750 ml)" like the paper register. */
  static packLabel(t: string): string {
    const n = Number(/^(\d+)/.exec((t || '').trim())?.[1] || 0);
    const short = n === 750 ? 'Qts.' : n === 375 ? 'Pts.' : n === 180 ? 'Nps.' : n === 1000 ? '1 लीटर' : '';
    return short ? `${short} (${n} मि.ली.)` : (t || '');
  }

  /** "750ml" → "Qts." like the paper sheet. */
  static packShort(t: string): string {
    const n = Number(/^(\d+)/.exec((t || '').trim())?.[1] || 0);
    return n === 750 ? 'Qts.' : n === 375 ? 'Pts.' : n === 180 ? 'Nps.' : n === 1000 ? '1 ली.' : n === 90 ? '90 मि.ली.' : (t || '');
  }

  /** One saved entry (detail) as a पत्रक. */
  static patrakFromDetail(d: HaDetail): HaPatrak {
    const a = d.Account;
    return {
      SupplierId: a.SupplierId, SupplierName: a.SupplierName, UnitId: a.BottlingUnitId, UnitName: a.BottlingUnitName,
      EALTypeId: a.EALTypeId, EALTypeName: a.EALTypeName, From: a.PeriodFrom, To: a.PeriodTo,
      OpeningUnaffixed: a.OpeningUnaffixed, Received: a.Received, ReceivedRanges: d.ReceivedRanges,
      DamagedUnaffixed: a.DamagedUnaffixed, DamagedSerials: a.DamagedSerials, ClosingUnaffixed: a.ClosingUnaffixed, Lines: d.Lines
    };
  }

  static total(p: HaPatrak): number {
    return p.Lines.reduce((s, l) => s + (Number(l.OpeningAffixed) || 0), 0) + (Number(p.OpeningUnaffixed) || 0) + (Number(p.Received) || 0);
  }

  /** The पत्रक table in the paper layout (used on screen and in print). */
  static patrakTable(p: HaPatrak, filler = false): string {
    const f = (n: any) => (Number(n) || 0).toString();
    const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const sum = (k: keyof HaLine) => p.Lines.reduce((s, l) => s + (Number(l[k]) || 0), 0);
    const n = p.Lines.length || 1;
    const last = p.Lines.length - 1;
    const rng = (p.ReceivedRanges || []).map(r => `<div>${esc(r.Start)}</div><div>${esc(r.End)}</div>`).join('') || '<div>—</div>';
    const rows = p.Lines.map((l, i) => `<tr>
      <td class="k">${esc(HologramAccountService.packShort(l.PackSizeType))}</td><td>${f(l.OpeningAffixed)}</td>
      <td class="k">${i === last ? 'All' : esc(HologramAccountService.packShort(l.PackSizeType))}</td><td>${i === last ? f(p.OpeningUnaffixed) : '0'}</td>
      ${i === 0 ? `<td rowspan="${n}" class="c rng">${rng}</td><td rowspan="${n}" class="c">${f(HologramAccountService.total(p))}</td>` : ''}
      <td class="k">${esc(HologramAccountService.packShort(l.PackSizeType))}</td><td>${f(l.Dispatched)}</td>
      <td class="c">${f(l.Damaged)}</td>
      <td class="k">${esc(HologramAccountService.packShort(l.PackSizeType))}</td><td>${f(l.ClosingAffixed)}</td>
      <td class="k">${i === last ? 'All' : esc(HologramAccountService.packShort(l.PackSizeType))}</td><td>${i === last ? f(p.ClosingUnaffixed) : '0'}</td>
    </tr>`).join('');
    return `<table class="pk">
<thead>
<tr><th colspan="4">प्रारंभिक स्कंध</th><th rowspan="2">होलोग्राम की प्राप्ति सिरियल नं.<br>से सिरियल नं. तक</th><th rowspan="2">कुल होलोग्राम</th>
<th rowspan="2" colspan="2">होलोग्राम युक्त मदिरा<br>प्रदाय की कुल मात्रा</th><th rowspan="2">विकृत एवं नष्ट<br>होलोग्राम</th><th colspan="4">शेष बचे होलोग्राम</th></tr>
<tr><th colspan="2">बोतल में चस्पा<br>होलोग्राम की मात्रा</th><th colspan="2">बिना चस्पा वाले<br>होलोग्राम की मात्रा</th>
<th colspan="2">बोतल में चस्पा<br>होलोग्राम की मात्रा</th><th colspan="2">बिना चस्पा वाले<br>होलोग्राम की मात्रा</th></tr>
</thead>
<tbody>${rows}
<tr class="sub"><td></td><td>${f(sum('OpeningAffixed'))}</td><td></td><td>${f(p.OpeningUnaffixed)}</td><td class="c"><u>${f(p.Received)}</u></td><td></td>
<td></td><td>${f(sum('Dispatched'))}</td><td class="c">${f(sum('Damaged') + (Number(p.DamagedUnaffixed) || 0))}</td><td></td><td>${f(sum('ClosingAffixed'))}</td><td></td><td>${f(p.ClosingUnaffixed)}</td></tr>
${filler ? '<tr class="fill"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>' : ''}
</tbody>
<tfoot><tr><td colspan="2">${f(sum('OpeningAffixed'))}</td><td colspan="2">${f(p.OpeningUnaffixed)}</td><td class="c">${f(p.Received)}</td><td class="c">${f(HologramAccountService.total(p))}</td>
<td colspan="2">${f(sum('Dispatched'))}</td><td class="c">${f(sum('Damaged') + (Number(p.DamagedUnaffixed) || 0))}</td><td colspan="2">${f(sum('ClosingAffixed'))}</td><td colspan="2">${f(p.ClosingUnaffixed)}</td></tr></tfoot>
</table>`;
  }

  static readonly patrakCss = `.pk{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}
.pk th,.pk td{border:1px solid #000;padding:4px 6px;text-align:right;vertical-align:top}
.pk th{text-align:center;font-weight:600}.pk td.k{text-align:left;width:38px}.pk td.c{text-align:center}
.pk td.rng div{line-height:1.35}.pk tr.fill td{height:300px;border-top:0;border-bottom:1px solid #000}.pk tr.sub td{font-weight:700;border-top:1px solid #000}.pk tfoot td{font-weight:700}`;

  static dmy(s?: string): string {
    if (!s) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : new Date(s).toLocaleDateString('en-GB');
  }

  // ------------------------------------------------------------------ CL sheet (देशी मदिरा)
  static isCl(typeId?: number | null): boolean { return typeId === 3 || typeId === 4; }

  /** 750 → बोतल, 375 → अद्धी, 180 → पाव (CL paper). */
  static clSize(t: string): string {
    const n = Number(/^(\d+)/.exec((t || '').trim())?.[1] || 0);
    return n === 750 ? 'बोतल' : n === 375 ? 'अद्धी' : n === 180 ? 'पाव' : (t || '');
  }

  /** Indian grouping (15,73,444); 0 → "-" like the CL paper. */
  static inr(n: any): string {
    const v = Math.round(Number(n) || 0);
    if (!v) return '-';
    const neg = v < 0, x = String(Math.abs(v));
    const last3 = x.slice(-3), rest = x.slice(0, -3);
    return (neg ? '-' : '') + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3;
  }

  static monthHi(iso: string): string {
    const m = /^(\d{4})-(\d{2})/.exec(iso || '');
    const names = ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
    return m ? `${names[Number(m[2]) - 1]} ${m[1]}` : '';
  }

  /** Masala first, then Plain (as on the paper). */
  static clOrder(ps: HaPatrak[]): HaPatrak[] { return [...ps].sort((a, b) => (b.EALTypeId || 0) - (a.EALTypeId || 0)); }

  /** CL table: one block per label (बोतल / अद्धी / पाव / योग) and महायोग. */
  static clTable(psIn: HaPatrak[]): string {
    const ps = HologramAccountService.clOrder(psIn);
    const I = HologramAccountService.inr;
    const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const sumL = (p: HaPatrak, k: keyof HaLine) => p.Lines.reduce((s, l) => s + (Number(l[k]) || 0), 0);
    const dmg = (p: HaPatrak) => sumL(p, 'Damaged') + sumL(p, 'DamagedUnaffixed');
    const tot = (p: HaPatrak) => sumL(p, 'OpeningAffixed') + sumL(p, 'OpeningUnaffixed') + (Number(p.Received) || 0);
    let body = '';
    for (const p of ps) {
      const n = p.Lines.length;
      const name = esc(p.LabelName || p.EALTypeName || '');
      const rng = (p.ReceivedRanges || []).map(r => `<div class="s">${esc(r.Start)} – ${esc(r.End)}</div>`).join('');
      p.Lines.forEach((l, i) => {
        body += `<tr>${i === 0 ? `<td rowspan="${n + 1}" class="lbl">${name}</td>` : ''}<td class="sz">${esc(HologramAccountService.clSize(l.PackSizeType))}</td>
          <td>${I(l.OpeningAffixed)}</td><td>${I(l.OpeningUnaffixed)}</td>
          ${i === 0 ? `<td rowspan="${n}" class="c">${I(p.Received)}${rng}</td><td rowspan="${n}" class="c">${I(tot(p))}</td>` : ''}
          <td>${I(l.Dispatched)}</td>
          ${i === 0 ? `<td rowspan="${n}" class="c">${I(dmg(p))}</td>` : ''}
          <td>${I(l.ClosingAffixed)}</td><td>${I(l.ClosingUnaffixed)}</td></tr>`;
      });
      body += `<tr class="yog"><td class="sz">योग</td><td>${I(sumL(p, 'OpeningAffixed'))}</td><td>${I(sumL(p, 'OpeningUnaffixed'))}</td>
        <td class="c">${I(p.Received)}</td><td class="c">${I(tot(p))}</td><td>${I(sumL(p, 'Dispatched'))}</td><td class="c">${I(dmg(p))}</td>
        <td>${I(sumL(p, 'ClosingAffixed'))}</td><td>${I(sumL(p, 'ClosingUnaffixed'))}</td></tr>`;
    }
    const all = (f: (p: HaPatrak) => number) => ps.reduce((s, p) => s + f(p), 0);
    body += `<tr class="maha"><td colspan="2" class="c">महायोग</td><td>${I(all(p => sumL(p, 'OpeningAffixed')))}</td><td>${I(all(p => sumL(p, 'OpeningUnaffixed')))}</td>
      <td class="c">${I(all(p => Number(p.Received) || 0))}</td><td class="c">${I(all(tot))}</td><td>${I(all(p => sumL(p, 'Dispatched')))}</td>
      <td class="c">${I(all(dmg))}</td><td>${I(all(p => sumL(p, 'ClosingAffixed')))}</td><td>${I(all(p => sumL(p, 'ClosingUnaffixed')))}</td></tr>`;
    return `<table class="clt"><thead>
<tr><th rowspan="2" colspan="2">प्रकार</th><th colspan="2">होलोग्राम का प्रारंभिक स्कंध</th><th rowspan="2">प्राप्त होलोग्राम की मात्रा<br>"संख्या व विवरण"</th>
<th rowspan="2">होलोग्राम का कुल योग<br>(नग में)</th><th rowspan="2">होलोग्राम युक्त मदिरा प्रदाय<br>की कुल मात्रा (नग में)</th><th rowspan="2">विकृत व नष्ट हुये होलोग्राम<br>की कुल मात्रा (नग में)</th>
<th colspan="2">होलोग्राम का अंतिम स्कंध</th></tr>
<tr><th>बोतल में चस्पा होलोग्राम<br>की मात्रा (नग में)</th><th>बिना चस्पा वाले होलोग्राम<br>की मात्रा "संख्या व विवरण"</th>
<th>बोतल में चस्पा होलोग्राम<br>की मात्रा (नग में)</th><th>बिना चस्पा वाले होलोग्राम की<br>मात्रा "संख्या व विवरण"</th></tr>
</thead><tbody>${body}</tbody></table>`;
  }

  static readonly clCss = `.clt{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
.clt th,.clt td{border:1px solid #000;padding:5px 6px;text-align:right;vertical-align:middle}
.clt th{text-align:center;font-weight:600}.clt td.c{text-align:center}.clt td.sz{text-align:left;font-weight:600}
.clt td.lbl{text-align:center;font-weight:700;width:90px}.clt td .s{font-size:10px;font-weight:400}
.clt tr.yog td{font-weight:700}.clt tr.maha td{font-weight:700;font-size:13px}`;

  /** Header lines of the CL sheet. */
  static clHead(ps: HaPatrak[]): string {
    const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const p = ps[0];
    if (!p) return '';
    return `<div class="clh">
<p class="t t2">${esc(p.SupplierName || '')}${p.SupplierAddress ? ' ' + esc(p.SupplierAddress) : ''}</p>
<p class="t">देशी मदिरा प्रदायकर्ता कंपनी की ओर से प्रस्तुत होलोग्राम का खपत पत्रक</p>
<p class="t">दिनांक ${HologramAccountService.dmy(p.From)} से ${HologramAccountService.dmy(p.To)} तक माह ${HologramAccountService.monthHi(p.To)}</p></div>`;
  }

  /** Printable CL होलोग्राम खपत पत्रक (Masala + Plain together). */
  static printCl(ps: HaPatrak[]): void {
    if (!ps.length) return;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>होलोग्राम खपत पत्रक</title>
<style>body{font-family:'Noto Sans Devanagari','Mangal',Arial,sans-serif;margin:18px;color:#000}
.t{text-align:center;margin:0;font-size:14px}.t2{font-size:17px;font-weight:700}.clh{position:relative}.jk{position:absolute;left:0;top:0;font-size:12px;line-height:1.6}
${HologramAccountService.clCss}
@page{size:A4 landscape;margin:0}@media print{body{margin:0;padding:10mm 12mm}}</style></head><body>
${HologramAccountService.clHead(ps)}
${HologramAccountService.clTable(ps)}
<script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open(); w.document.write(html); w.document.close();
  }

  /** Printable होलोग्राम खपत पत्रक in the paper layout – opens the print dialog. */
  static printPatrak(p: HaPatrak): void {
    const esc = (v: any) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const noEntry = (p.Days || []).filter(d => d.Missing || d.IsNoEntry);
    const notes = noEntry.length ? `<div class="meta"><b>जिन दिनों प्रविष्टि नहीं हुई:</b> ${noEntry.map(d =>
      `${HologramAccountService.dmy(d.Date)} – ${d.Missing ? 'कारण नहीं दिया गया' : esc(d.Remark || '')}`).join('; ')}</div>` : '';
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>होलोग्राम खपत पत्रक</title>
<style>body{font-family:'Noto Sans Devanagari','Mangal',Arial,sans-serif;margin:18px;color:#000}
.t{text-align:center;margin:0}.t1{font-size:14px;text-decoration:underline}.t2{font-size:19px;font-weight:600;margin-top:4px}.t3,.t4{font-size:15px}
${HologramAccountService.patrakCss}
.meta{font-size:12px;margin-top:8px}.sign{margin-top:56px;display:flex;justify-content:space-between;font-size:12px}
@page{size:A4 landscape;margin:0}@media print{body{margin:0;padding:10mm 12mm}}</style></head><body>
<p class="t t1">होलोग्राम खपत पत्रक</p>
<p class="t t2">${esc(p.SupplierName || '')}</p>
<p class="t t3">${esc(p.UnitName || '')}${p.UnitAddress ? ' ' + esc(p.UnitAddress) : ''}</p>
<p class="t t4">दिनांक ${HologramAccountService.dmy(p.From)} - ${HologramAccountService.dmy(p.To)}</p>
${HologramAccountService.patrakTable(p, true)}
${p.DamagedUnaffixed ? `<div class="meta">बिना चस्पा वाले विकृत एवं नष्ट होलोग्राम: ${esc(p.DamagedUnaffixed)}${p.DamagedSerials ? ' (सिरियल: ' + esc(p.DamagedSerials) + ')' : ''}</div>` : ''}
${notes}
<script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open(); w.document.write(html); w.document.close();
  }

  /** Old name kept for callers: prints one saved entry as a पत्रक. */
  static print(d: HaDetail): void { HologramAccountService.printPatrak(HologramAccountService.patrakFromDetail(d)); }
}
