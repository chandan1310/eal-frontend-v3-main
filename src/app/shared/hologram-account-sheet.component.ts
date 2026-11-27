import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HaDetail, HologramAccountService } from '../services/hologram-account.service';

/** Read-only Hologram Account in the paper register layout (used by the unit and the officer). */
@Component({
  selector: 'app-hologram-account-sheet',
  standalone: true,
  imports: [CommonModule],
  styles: [`
.hs-meta { display: flex; flex-wrap: wrap; gap: 6px 22px; font-size: .82rem; color: #475569; margin-bottom: 10px; }
.hs-meta b { color: #0f2c59; }
.hs-wrap { overflow-x: auto; }
.hs { width: 100%; border-collapse: collapse; font-size: .82rem; min-width: 860px; }
.hs th, .hs td { border: 1px solid #dfe5ee; padding: 6px 8px; text-align: right; vertical-align: middle; font-variant-numeric: tabular-nums; }
.hs th { background: #f4f7fb; color: #334155; font-size: .7rem; font-weight: 700; text-align: center; line-height: 1.25; }
.hs th small { display: block; font-size: 1em; font-weight: 700; color: #334155; }
.hs td.l { text-align: left; font-weight: 600; color: #0f2c59; white-space: nowrap; }
.hs td.rng { text-align: left; font-size: .74rem; color: #475569; }
.hs td.rng b { display: block; color: #0f2c59; font-size: .82rem; margin-top: 2px; }
.hs tfoot td { background: #f8fafc; font-weight: 700; color: #0f2c59; }
.hs .tot { background: #eef4fd; font-weight: 700; color: #1f4f8b; }
.hs-chk { margin-top: 8px; font-size: .78rem; padding: 6px 10px; border-radius: 8px; display: inline-block; }
.hs-chk.ok { background: #dcfce7; color: #166534; } .hs-chk.bad { background: #fee2e2; color: #991b1b; }
.hs-note { margin-top: 8px; font-size: .8rem; color: #475569; }
.hs-note b { color: #0f2c59; }
.hs-hist { margin-top: 12px; border-top: 1px solid #edf0f5; padding-top: 8px; font-size: .76rem; color: #64748b; }
.hs-hist div { padding: 2px 0; }
.hs-hist b { color: #334155; }
`],
  template: `
@if (d) {
  <div class="hs-meta">
    <span>इकाई: <b>{{ d.Account.BottlingUnitName || d.Account.SupplierName }}</b></span>
    <span>लेबल प्रकार: <b>{{ d.Account.EALTypeName }}</b></span>
    <span>अवधि: <b>{{ d.Account.PeriodFrom | date:'dd/MM/yyyy' }} – {{ d.Account.PeriodTo | date:'dd/MM/yyyy' }}</b></span>
    @if (d.Account.SubmittedDate) { <span>प्रस्तुत: <b>{{ d.Account.SubmittedDate | date:'dd/MM/yyyy HH:mm' }}</b></span> }
  </div>
  <div class="hs-wrap">
    <table class="hs">
      <thead>
        <tr>
          <th rowspan="2">साइज़</th>
          <th colspan="2">प्रारंभिक स्कंध</th>
          <th rowspan="2">होलोग्राम की प्राप्ति<small>सिरियल नं. से सिरियल नं. तक</small></th>
          <th rowspan="2">कुल होलोग्राम</th>
          <th rowspan="2">इस अवधि में बोतल पर<small>चस्पा किए गए होलोग्राम</small></th>
          <th rowspan="2">होलोग्राम युक्त मदिरा<small>प्रदाय की कुल मात्रा</small></th>
          <th rowspan="2">विकृत एवं नष्ट<small>होलोग्राम</small></th>
          <th colspan="2">शेष बचे होलोग्राम</th>
        </tr>
        <tr><th>बोतल में चस्पा<small>होलोग्राम की मात्रा</small></th><th>बिना चस्पा वाले<small>होलोग्राम की मात्रा</small></th><th>बोतल में चस्पा<small>होलोग्राम की मात्रा</small></th><th>बिना चस्पा वाले<small>होलोग्राम की मात्रा</small></th></tr>
      </thead>
      <tbody>
        @for (l of d.Lines; track l.PackSizeId; let first = $first) {
          <tr>
            <td class="l">{{ label(l.PackSizeType) }}</td>
            <td>{{ l.OpeningAffixed | number }}</td>
            @if (first) {
              <td [attr.rowspan]="d.Lines.length">{{ d.Account.OpeningUnaffixed | number }}</td>
              <td [attr.rowspan]="d.Lines.length" class="rng">
                @for (r of d.ReceivedRanges; track $index) { <div>{{ r.Start }} – {{ r.End }}</div> } @empty { <div>—</div> }
                <b>{{ d.Account.Received | number }}</b>
              </td>
              <td [attr.rowspan]="d.Lines.length" class="tot">{{ d.Account.Total | number }}</td>
            }
            <td>{{ l.Affixed | number }}</td>
            <td>{{ l.Dispatched | number }}</td>
            <td>{{ l.Damaged | number }}</td>
            <td>{{ l.ClosingAffixed | number }}</td>
            @if (first) { <td [attr.rowspan]="d.Lines.length">{{ d.Account.ClosingUnaffixed | number }}</td> }
          </tr>
        }
      </tbody>
      <tfoot>
        <tr>
          <td class="l">योग</td>
          <td>{{ sum('OpeningAffixed') | number }}</td><td>{{ d.Account.OpeningUnaffixed | number }}</td>
          <td>{{ d.Account.Received | number }}</td><td class="tot">{{ d.Account.Total | number }}</td>
          <td>{{ sum('Affixed') | number }}</td><td>{{ sum('Dispatched') | number }}</td>
          <td>{{ sum('Damaged') + d.Account.DamagedUnaffixed | number }}</td>
          <td>{{ sum('ClosingAffixed') | number }}</td><td>{{ d.Account.ClosingUnaffixed | number }}</td>
        </tr>
      </tfoot>
    </table>
  </div>
  <div class="hs-chk" [class.ok]="balanced" [class.bad]="!balanced">
    कुल {{ d.Account.Total | number }} − प्रदाय {{ sum('Dispatched') | number }} − नष्ट {{ sum('Damaged') + d.Account.DamagedUnaffixed | number }}
    = शेष {{ sum('ClosingAffixed') + d.Account.ClosingUnaffixed | number }} {{ balanced ? '✓ हिसाब सही है' : '✗ हिसाब नहीं मिल रहा' }}
  </div>
  @if (d.Account.DamagedUnaffixed) {
    <div class="hs-note">बिना चस्पा वाले नष्ट होलोग्राम: <b>{{ d.Account.DamagedUnaffixed | number }}</b> @if (d.Account.DamagedSerials) { · सिरियल: {{ d.Account.DamagedSerials }} }</div>
  }
  @if (d.Account.Remark) { <div class="hs-note">इकाई की टिप्पणी: {{ d.Account.Remark }}</div> }
  @if (d.Account.OfficerRemark) { <div class="hs-note"><b>अधिकारी:</b> {{ d.Account.OfficerRemark }}</div> }
  @if (d.History.length) {
    <div class="hs-hist">
      @for (h of d.History; track $index) {
        <div><b>{{ actionHi(h.ActionCode) }}</b> · {{ h.ActionDate | date:'dd/MM/yyyy HH:mm' }}@if (h.ByName) { · {{ h.ByName }} }@if (h.Remarks) { · {{ h.Remarks }} }</div>
      }
    </div>
  }
}
`
})
export class HologramAccountSheetComponent {
  @Input() d: HaDetail | null = null;
  label(t: string): string { return HologramAccountService.packLabel(t); }
  actionHi(c: string): string { return HologramAccountService.actionHi(c); }
  sum(k: 'OpeningAffixed' | 'Affixed' | 'Dispatched' | 'Damaged' | 'ClosingAffixed'): number {
    return (this.d?.Lines || []).reduce((s, l) => s + (Number(l[k]) || 0), 0);
  }
  get balanced(): boolean {
    if (!this.d) return true;
    const a = this.d.Account;
    return a.Total - this.sum('Dispatched') - this.sum('Damaged') - a.DamagedUnaffixed === this.sum('ClosingAffixed') + a.ClosingUnaffixed;
  }
}
