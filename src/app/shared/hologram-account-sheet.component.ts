import { Component, Input, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HaPatrak, HologramAccountService } from '../services/hologram-account.service';

/** Read-only होलोग्राम खपत पत्रक in the paper layout (used by the unit and the officer). */
@Component({
  selector: 'app-hologram-account-sheet',
  standalone: true,
  imports: [CommonModule],
  encapsulation: ViewEncapsulation.None,
  styles: [`
.pk-sheet { background: #fff; color: #000; }
.pk-sheet .pk-t { text-align: center; margin: 0; }
.pk-sheet .pk-t1 { font-size: .82rem; text-decoration: underline; }
.pk-sheet .pk-t2 { font-size: 1.12rem; font-weight: 600; margin-top: 2px; }
.pk-sheet .pk-t3, .pk-sheet .pk-t4 { font-size: .9rem; }
.pk-sheet .pk-wrap { overflow-x: auto; }
.pk-sheet .pk { width: 100%; min-width: 900px; border-collapse: collapse; font-size: .8rem; margin-top: 10px; }
.pk-sheet .pk th, .pk-sheet .pk td { border: 1px solid #000; padding: 4px 6px; text-align: right; vertical-align: top; font-variant-numeric: tabular-nums; }
.pk-sheet .pk th { text-align: center; font-weight: 600; background: #f8fafc; }
.pk-sheet .pk td.k { text-align: left; width: 40px; } .pk-sheet .pk td.c { text-align: center; }
.pk-sheet .pk td.rng div { line-height: 1.35; }
.pk-sheet .pk tr.sub td, .pk-sheet .pk tfoot td { font-weight: 700; }
.pk-sheet .clh { position: relative; } .pk-sheet .clh .t { text-align: center; margin: 0; font-size: .9rem; } .pk-sheet .clh .t2 { font-size: 1.08rem; font-weight: 700; } .pk-sheet .jk { position: absolute; left: 0; top: 0; font-size: .74rem; line-height: 1.6; }
.pk-sheet .clt { width: 100%; min-width: 980px; border-collapse: collapse; font-size: .8rem; margin-top: 8px; }
.pk-sheet .clt th, .pk-sheet .clt td { border: 1px solid #000; padding: 5px 6px; text-align: right; vertical-align: middle; font-variant-numeric: tabular-nums; }
.pk-sheet .clt th { text-align: center; font-weight: 600; background: #f8fafc; }
.pk-sheet .clt td.c { text-align: center; } .pk-sheet .clt td.sz { text-align: left; font-weight: 600; }
.pk-sheet .clt td.lbl { text-align: center; font-weight: 700; width: 100px; } .pk-sheet .clt td .s { font-size: .68rem; font-weight: 400; }
.pk-sheet .clt tr.yog td, .pk-sheet .clt tr.maha td { font-weight: 700; }
.pk-sheet .pk-note { margin-top: 8px; font-size: .8rem; color: #334155; }
.pk-sheet .pk-chk { margin-top: 8px; font-size: .78rem; padding: 5px 10px; border-radius: 8px; display: inline-block; }
.pk-sheet .pk-chk.ok { background: #dcfce7; color: #166534; } .pk-sheet .pk-chk.bad { background: #fee2e2; color: #991b1b; }
`],
  template: `
@if (cl?.length) {
  <div class="pk-sheet">
    <div [innerHTML]="clHead"></div>
    <div class="pk-wrap" [innerHTML]="clTable"></div>
  </div>
} @else if (p) {
  <div class="pk-sheet">
    <p class="pk-t pk-t1">होलोग्राम खपत पत्रक</p>
    <p class="pk-t pk-t2">{{ p.SupplierName }}</p>
    @if (p.UnitName) { <p class="pk-t pk-t3">{{ p.UnitName }}@if (p.UnitAddress) { {{ ' ' + p.UnitAddress }} }</p> }
    <p class="pk-t pk-t4">दिनांक {{ dmy(p.From) }} - {{ dmy(p.To) }}</p>
    <div class="pk-wrap" [innerHTML]="table"></div>
    <div class="pk-chk" [class.ok]="balanced" [class.bad]="!balanced">
      कुल {{ total }} − प्रदाय {{ sum('Dispatched') }} − विकृत/नष्ट {{ sum('Damaged') + (p.DamagedUnaffixed || 0) }}
      = शेष {{ sum('ClosingAffixed') + p.ClosingUnaffixed }} {{ balanced ? '✓ हिसाब सही है' : '✗ हिसाब नहीं मिल रहा' }}
    </div>
    @if (p.DamagedUnaffixed) {
      <div class="pk-note">बिना चस्पा वाले विकृत एवं नष्ट होलोग्राम: <b>{{ p.DamagedUnaffixed }}</b>@if (p.DamagedSerials) { · सिरियल: {{ p.DamagedSerials }} }</div>
    }
  </div>
}
`
})
export class HologramAccountSheetComponent {
  @Input() p: HaPatrak | null = null;
  /** CL: Masala + Plain together in the देशी मदिरा layout. */
  @Input() cl: HaPatrak[] | null = null;

  get clHead(): string { return this.cl ? HologramAccountService.clHead(this.cl) : ''; }
  get clTable(): string { return this.cl ? HologramAccountService.clTable(this.cl) : ''; }

  get table(): string { return this.p ? HologramAccountService.patrakTable(this.p) : ''; }
  get total(): number { return this.p ? HologramAccountService.total(this.p) : 0; }
  dmy(s?: string): string { return HologramAccountService.dmy(s); }
  sum(k: 'OpeningAffixed' | 'Affixed' | 'Dispatched' | 'Damaged' | 'ClosingAffixed'): number {
    return (this.p?.Lines || []).reduce((s, l) => s + (Number(l[k]) || 0), 0);
  }
  /** Total − supplied − damaged = left (affixed + unaffixed). */
  get balanced(): boolean {
    if (!this.p) return true;
    return this.total - this.sum('Dispatched') - this.sum('Damaged') - (this.p.DamagedUnaffixed || 0) === this.sum('ClosingAffixed') + this.p.ClosingUnaffixed;
  }
}
