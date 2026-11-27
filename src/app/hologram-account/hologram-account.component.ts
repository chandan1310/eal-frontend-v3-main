import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { ToastService } from '../services/toast.service';
import {
  HologramAccountService, HaAccount, HaContext, HaDetail, HaPrepare, HaRange, HaType
} from '../services/hologram-account.service';
import { HologramAccountSheetComponent } from '../shared/hologram-account-sheet.component';

interface FormLine { PackSizeId: number; PackSizeType: string; OpeningAffixed: number; Affixed: number; Dispatched: number; Damaged: number; }

/**
 * Hologram Account – bottling unit login.
 *   Pick unit, EAL type and period → opening comes from the previous statement, labels received come from the app.
 *   The unit enters per pack size: labels affixed, liquor dispatched, damaged; closing is worked out.
 *   Save draft or Submit → Excise officer verifies / returns (Verify Hologram Account).
 */
@Component({
  selector: 'app-hologram-account',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, HologramAccountSheetComponent],
  templateUrl: './hologram-account.component.html',
  styleUrls: ['../shared/indent-ui.css', './hologram-account.component.css']
})
export class HologramAccountComponent implements OnInit {
  ctx: HaContext | null = null;
  list: HaAccount[] = [];
  loadingList = false;

  // form
  formOpen = false;
  editId: number | null = null;
  unitId: number | null = null;
  typeId: number | null = null;
  from = '';
  to = '';
  prep: HaPrepare | null = null;
  preparing = false;
  openingUnaffixed = 0;
  damagedUnaffixed = 0;
  damagedSerials = '';
  remark = '';
  lines: FormLine[] = [];
  saving = false;
  returnedRemark = '';

  // view
  view: HaDetail | null = null;
  today = this.iso(new Date());

  constructor(private svc: HologramAccountService, private toast: ToastService) { }

  ngOnInit(): void {
    this.svc.context().subscribe({
      next: c => { this.ctx = c; if (c?.Installed) this.loadList(); },
      error: () => this.ctx = { Installed: false }
    });
  }

  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  loadList(): void {
    this.loadingList = true;
    this.svc.my().subscribe({
      next: l => { this.list = l || []; this.loadingList = false; },
      error: () => { this.list = []; this.loadingList = false; }
    });
  }

  get types(): HaType[] { return this.ctx?.Types || []; }
  count(st: number): number { return this.list.filter(a => a.Status === st).length; }
  label(t: string): string { return HologramAccountService.packLabel(t); }
  statusHi(s: number): string { return HologramAccountService.statusHi(s); }

  // ---------------------------------------------------------------- new / edit
  /** New statement: period continues after the last statement of the same unit + type, else this month till today. */
  newStatement(): void {
    this.editId = null;
    this.unitId = this.ctx?.Units?.length ? this.ctx.Units[0].UnitId : null;   // always one unit – opening and received labels belong to a unit
    this.typeId = this.types.length === 1 ? this.types[0].EALTypeId : (this.types[0]?.EALTypeId ?? null);
    this.remark = ''; this.damagedUnaffixed = 0; this.damagedSerials = ''; this.returnedRemark = '';
    this.setDefaultPeriod();
    this.formOpen = true;
    this.view = null;
    this.prepare();
  }

  private setDefaultPeriod(): void {
    const last = this.list.filter(a => a.EALTypeId === this.typeId && (a.BottlingUnitId ?? null) === this.unitId)
      .sort((a, b) => String(b.PeriodTo).localeCompare(String(a.PeriodTo)))[0];
    const n = new Date();
    if (last) {
      const d = new Date(String(last.PeriodTo).slice(0, 10)); d.setDate(d.getDate() + 1);
      this.from = this.iso(d);
    } else {
      this.from = this.iso(new Date(n.getFullYear(), n.getMonth(), 1));
    }
    this.to = this.today < this.from ? this.from : this.today;
  }

  onKeyChange(): void { if (!this.editId) this.setDefaultPeriod(); this.prepare(); }

  prepare(): void {
    if (!this.typeId || !this.from || !this.to) return;
    if (this.to < this.from) { this.prep = null; return; }
    this.preparing = true;
    const keep = new Map(this.lines.map(l => [l.PackSizeId, l]));
    this.svc.prepare({ ealTypeId: this.typeId, from: this.from, to: this.to, unitId: this.unitId, accountId: this.editId }).subscribe({
      next: p => {
        this.prep = p;
        this.preparing = false;
        if (p.OpeningLocked) this.openingUnaffixed = p.OpeningUnaffixed;
        this.lines = p.Lines.map(x => {
          const old = keep.get(x.PackSizeId);
          return {
            PackSizeId: x.PackSizeId, PackSizeType: x.PackSizeType,
            OpeningAffixed: p.OpeningLocked ? x.OpeningAffixed : (old?.OpeningAffixed ?? 0),
            Affixed: old?.Affixed ?? 0, Dispatched: old?.Dispatched ?? 0, Damaged: old?.Damaged ?? 0
          };
        });
      },
      error: err => { this.preparing = false; this.prep = null; this.toast.show(err?.error?.message || 'लोड नहीं हो सका।', { class: 'danger' }); }
    });
  }

  /** Open a draft / returned statement again for correction. */
  edit(a: HaAccount): void {
    this.svc.detail(a.AccountId).subscribe({
      next: d => {
        this.editId = a.AccountId;
        this.unitId = a.BottlingUnitId ?? null;
        this.typeId = a.EALTypeId;
        this.from = String(a.PeriodFrom).slice(0, 10);
        this.to = String(a.PeriodTo).slice(0, 10);
        this.openingUnaffixed = a.OpeningUnaffixed;
        this.damagedUnaffixed = a.DamagedUnaffixed;
        this.damagedSerials = a.DamagedSerials || '';
        this.remark = a.Remark || '';
        this.returnedRemark = a.Status === 3 ? (a.OfficerRemark || '') : '';
        this.lines = d.Lines.map(l => ({ PackSizeId: l.PackSizeId, PackSizeType: l.PackSizeType, OpeningAffixed: l.OpeningAffixed, Affixed: l.Affixed, Dispatched: l.Dispatched, Damaged: l.Damaged }));
        this.formOpen = true;
        this.view = null;
        this.prepare();
      },
      error: err => this.toast.show(err?.error?.message || 'खुल नहीं सका।', { class: 'danger' })
    });
  }

  closeForm(): void { this.formOpen = false; this.prep = null; }

  num(v: any): number { const n = Math.floor(Number(v)); return isNaN(n) || n < 0 ? 0 : n; }

  // ---------------------------------------------------------------- calculations (same as the API)
  get received(): number { return this.prep?.Received || 0; }
  get ranges(): HaRange[] { return this.prep?.ReceivedRanges || []; }
  get locked(): boolean { return !!this.prep?.OpeningLocked; }
  closeAff(l: FormLine): number { return l.OpeningAffixed + l.Affixed - l.Dispatched - l.Damaged; }
  sum(k: 'OpeningAffixed' | 'Affixed' | 'Dispatched' | 'Damaged'): number { return this.lines.reduce((s, l) => s + (l[k] || 0), 0); }
  get closeAffTotal(): number { return this.lines.reduce((s, l) => s + this.closeAff(l), 0); }
  get closeUn(): number { return this.openingUnaffixed + this.received - this.sum('Affixed') - this.damagedUnaffixed; }
  get total(): number { return this.sum('OpeningAffixed') + this.openingUnaffixed + this.received; }

  get problem(): string {
    if (!this.typeId) return 'लेबल प्रकार चुनें।';
    if (!this.from || !this.to) return 'अवधि चुनें।';
    if (this.to < this.from) return '"तक" की तारीख "से" की तारीख से पहले नहीं हो सकती।';
    if (this.to > this.today) return 'अवधि भविष्य की तारीख पर समाप्त नहीं हो सकती।';
    const bad = this.lines.find(l => this.closeAff(l) < 0);
    if (bad) return `${this.label(bad.PackSizeType)}: भेजी + खराब बोतलें, बोतलों पर लगे लेबल से ज़्यादा हैं।`;
    if (this.closeUn < 0) return 'स्टोर में इतने लेबल थे ही नहीं – पहले चरण 1 में शुरुआती लेबल भरें या लगाए गए लेबल की संख्या जाँचें।';
    return '';
  }

  save(submit: boolean): void {
    if (this.problem) { this.toast.show(this.problem, { class: 'warning' }); return; }
    if (submit && this.damagedUnaffixed > 0 && !this.damagedSerials.trim()) {
      this.toast.show('बिना चस्पा नष्ट होलोग्राम के सिरियल नं. लिखें।', { class: 'warning' }); return;
    }
    this.saving = true;
    this.svc.save({
      AccountId: this.editId, BottlingUnitId: this.unitId, EALTypeId: this.typeId,
      PeriodFrom: this.from, PeriodTo: this.to,
      OpeningUnaffixed: this.openingUnaffixed, DamagedUnaffixed: this.damagedUnaffixed,
      DamagedSerials: this.damagedSerials.trim(), Remark: this.remark.trim(), Submit: submit,
      Lines: this.lines.map(l => ({ PackSizeId: l.PackSizeId, OpeningAffixed: l.OpeningAffixed, Affixed: l.Affixed, Dispatched: l.Dispatched, Damaged: l.Damaged }))
    }).subscribe({
      next: res => {
        this.saving = false;
        this.toast.show(res?.message || 'सहेजा गया।', { class: 'success' });
        if (submit) { this.formOpen = false; this.prep = null; }
        else if (res?.AccountId) this.editId = res.AccountId;
        this.loadList();
      },
      error: err => { this.saving = false; this.toast.show(err?.error?.message || 'सहेजा नहीं जा सका।', { class: 'danger' }); }
    });
  }

  remove(a: HaAccount): void {
    this.svc.deleteDraft(a.AccountId).subscribe({
      next: r => { this.toast.show(r?.message || 'हटाया गया।', { class: 'success' }); this.loadList(); },
      error: err => this.toast.show(err?.error?.message || 'हटाया नहीं जा सका।', { class: 'danger' })
    });
  }

  // ---------------------------------------------------------------- view / print
  open(a: HaAccount): void {
    this.svc.detail(a.AccountId).subscribe({
      next: d => this.view = d,
      error: err => this.toast.show(err?.error?.message || 'खुल नहीं सका।', { class: 'danger' })
    });
  }
  print(): void { if (this.view) HologramAccountService.print(this.view); }
}
