import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface HaPack { PackSizeId: number; PackSizeType: string; NoOfBottles?: number; }
export interface HaType { EALTypeId: number; Name: string; PackSizes: HaPack[]; }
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
}
export interface HaAccount {
  AccountId: number; SupplierId: number; SupplierName?: string; BottlingUnitId?: number; BottlingUnitName?: string;
  EALTypeId: number; EALTypeName?: string; PeriodFrom: string; PeriodTo: string;
  OpeningAffixed: number; OpeningUnaffixed: number; Received: number; Total: number;
  Dispatched: number; Damaged: number; DamagedUnaffixed: number; DamagedSerials?: string;
  ClosingAffixed: number; ClosingUnaffixed: number; OpeningLocked: boolean;
  Status: number; StatusName: string; Remark?: string; OfficerRemark?: string;
  SubmittedDate?: string; VerifiedDate?: string; VerifiedByName?: string;
}
export interface HaDetail {
  Account: HaAccount; Lines: HaLine[]; ReceivedRanges: HaRange[];
  History: { ActionCode: string; Remarks?: string; ActionDate: string; ByName?: string }[];
  CanVerify: boolean;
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
  queue(status: string): Observable<HaAccount[]> { return this.http.get<HaAccount[]>(`${this.base}/queue?status=${status}`, this.h); }
  action(id: number, action: 'VERIFY' | 'RETURN', remark: string): Observable<any> {
    return this.http.post(`${this.base}/${id}/action`, { Action: action, Remark: remark }, this.h);
  }

  // ------------------------------------------------------------------ helpers
  static statusHi(s: number): string {
    return ['प्रारूप', 'सत्यापन हेतु प्रस्तुत', 'सत्यापित', 'सुधार हेतु लौटाया गया'][s] ?? '';
  }
  static actionHi(c: string): string {
    return ({ SAVED: 'प्रारूप सहेजा', SUBMITTED: 'प्रस्तुत', RESUBMITTED: 'पुनः प्रस्तुत', VERIFIED: 'सत्यापित', RETURNED: 'सुधार हेतु लौटाया' } as any)[c] || c;
  }
  /** "750ml" → "Qts. (750 ml)" like the paper register. */
  static packLabel(t: string): string {
    const n = Number(/^(\d+)/.exec((t || '').trim())?.[1] || 0);
    const short = n === 750 ? 'Qts.' : n === 375 ? 'Pts.' : n === 180 ? 'Nps.' : n === 1000 ? '1 लीटर' : '';
    return short ? `${short} (${n} मि.ली.)` : (t || '');
  }

  /** Printable sheet in the paper format (Hindi headings) – opens the print dialog. */
  static print(d: HaDetail): void {
    const a = d.Account;
    const f = (n: number) => (Number(n) || 0).toLocaleString('en-IN');
    const dt = (s?: string) => s ? new Date(s).toLocaleDateString('en-GB') : '';
    const esc = (s: any) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    const rows = d.Lines.map((l, i) => `<tr>
        <td class="l">${esc(HologramAccountService.packLabel(l.PackSizeType))}</td><td>${f(l.OpeningAffixed)}</td>
        ${i === 0 ? `<td rowspan="${d.Lines.length}">${f(a.OpeningUnaffixed)}</td><td rowspan="${d.Lines.length}" class="l">${d.ReceivedRanges.map(r => `${r.Start} – ${r.End}`).join('<br>') || '—'}<br><b>${f(a.Received)}</b></td><td rowspan="${d.Lines.length}">${f(a.Total)}</td>` : ''}
        <td>${f(l.Affixed)}</td><td>${f(l.Dispatched)}</td><td>${f(l.Damaged)}</td><td>${f(l.ClosingAffixed)}</td>
        ${i === 0 ? `<td rowspan="${d.Lines.length}">${f(a.ClosingUnaffixed)}</td>` : ''}</tr>`).join('');
    const sum = (k: keyof HaLine) => d.Lines.reduce((s, l) => s + (Number(l[k]) || 0), 0);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>होलोग्राम लेखा ${esc(a.AccountId)}</title>
<style>body{font-family:'Noto Sans Devanagari','Mangal',Arial,sans-serif;margin:24px;color:#000}h2,h3,p{text-align:center;margin:2px 0}
table{width:100%;border-collapse:collapse;margin-top:14px;font-size:12px}th,td{border:1px solid #000;padding:5px 6px;text-align:right;vertical-align:top}
th{text-align:center;background:#f2f2f2}td.l{text-align:left}.foot td{font-weight:bold}.sign{margin-top:50px;display:flex;justify-content:space-between;font-size:12px}
.meta{font-size:12px;margin-top:8px}@media print{body{margin:10mm}}</style></head><body>
<h3>होलोग्राम लेखा</h3><h2>${esc(a.SupplierName || '')}</h2>
<p>${esc(a.BottlingUnitName || '')}${a.BottlingUnitName ? ' · ' : ''}${esc(a.EALTypeName || '')}</p>
<p>दिनांक ${dt(a.PeriodFrom)} – ${dt(a.PeriodTo)}</p>
<table><thead>
<tr><th rowspan="2">साइज़</th><th colspan="2">प्रारंभिक स्कंध</th><th rowspan="2">होलोग्राम की प्राप्ति<br>सिरियल नं. से सिरियल नं. तक</th><th rowspan="2">कुल होलोग्राम</th>
<th rowspan="2">इस अवधि में बोतल पर<br>चस्पा किए गए होलोग्राम</th><th rowspan="2">होलोग्राम युक्त मदिरा<br>प्रदाय की कुल मात्रा</th><th rowspan="2">विकृत एवं नष्ट<br>होलोग्राम</th><th colspan="2">शेष बचे होलोग्राम</th></tr>
<tr><th>बोतल में चस्पा<br>होलोग्राम की मात्रा</th><th>बिना चस्पा वाले<br>होलोग्राम की मात्रा</th><th>बोतल में चस्पा<br>होलोग्राम की मात्रा</th><th>बिना चस्पा वाले<br>होलोग्राम की मात्रा</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr class="foot"><td class="l">योग</td><td>${f(sum('OpeningAffixed'))}</td><td>${f(a.OpeningUnaffixed)}</td><td>${f(a.Received)}</td><td>${f(a.Total)}</td>
<td>${f(sum('Affixed'))}</td><td>${f(sum('Dispatched'))}</td><td>${f(sum('Damaged') + a.DamagedUnaffixed)}</td><td>${f(sum('ClosingAffixed'))}</td><td>${f(a.ClosingUnaffixed)}</td></tr></tfoot></table>
${a.DamagedUnaffixed ? `<div class="meta">बिना चस्पा वाले विकृत एवं नष्ट होलोग्राम: ${f(a.DamagedUnaffixed)} ${a.DamagedSerials ? '(सिरियल: ' + esc(a.DamagedSerials) + ')' : ''}</div>` : ''}
${a.Remark ? `<div class="meta">इकाई की टिप्पणी: ${esc(a.Remark)}</div>` : ''}
<div class="meta">स्थिति: ${esc(HologramAccountService.statusHi(a.Status))}${a.VerifiedDate ? ' · ' + dt(a.VerifiedDate) + (a.VerifiedByName ? ' · ' + esc(a.VerifiedByName) : '') : ''}${a.OfficerRemark ? ' · अधिकारी: ' + esc(a.OfficerRemark) : ''}</div>
<div class="sign"><div>इकाई के प्रतिनिधि के हस्ताक्षर</div><div>आबकारी अधिकारी<br>${esc(a.BottlingUnitName || a.SupplierName || '')}</div></div>
<script>window.onload=function(){window.print();}</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.open(); w.document.write(html); w.document.close();
  }
}
