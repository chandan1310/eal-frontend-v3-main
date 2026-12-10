import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { ToastService } from '../../../core/services/toast.service';
import {
  HologramAccountService, HaContext, HaDay, HaDayRow, HaPatrak, HaRange, HaType
} from '../services/hologram-account.service';
import { HologramAccountSheetComponent } from '../components/hologram-account-sheet.component';
import { printHoloSheet } from '../services/hologram-sheet';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

interface FormLine {
  PackSizeId: number; PackSizeType: string; OpeningAffixed: number; Affixed: number; Dispatched: number; Damaged: number;
  /** CL only: unaffixed per size */
  OpeningUnaffixed: number; ReceivedQty: number; DamagedUnaffixed: number;
}

/**
 * होलोग्राम खपत पत्रक – bottling unit login, daily entry.
 *   Pick a date → opening comes from the previous day, labels received that day come from the app.
 *   The unit enters per pack size: labels affixed, liquor supplied, damaged; closing is worked out.
 *   A day with nothing (or days left out) needs a reason. The register shows every day; the पत्रक prints a date range.
 */
@Component({
  selector: 'app-hologram-account',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, HologramAccountSheetComponent],
  templateUrl: './hologram-account.component.html',
  styleUrls: ['../../../shared/styles/indent-ui.css', './hologram-account.component.css']
})
export class HologramAccountComponent implements OnInit {
  ctx: HaContext | null = null;
  unitId: number | null = null;
  typeId: number | null = null;
  today = this.iso(new Date());

  // daily form
  date = this.today;
  day: HaDay | null = null;
  loadingDay = false;
  lines: FormLine[] = [];
  openingUnaffixed = 0;
  damagedUnaffixed = 0;
  damagedSerials = '';
  remark = '';
  missedRemark = '';
  saving = false;
  /** Save was pressed once: only then a day with nothing asks for the reason. */
  tried = false;
  /** new = empty form for a date with no entry; view = saved day (summary only); edit = saved day opened for correction. */
  mode: 'new' | 'view' | 'edit' = 'new';
  /** Edit of the first entry: the opening stock opens only on request. */
  openEdit = false;

  // register + पत्रक
  from = this.iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  to = this.today;
  patrak: HaPatrak | null = null;
  loadingReg = false;
  showPatrak = false;
  /** पत्रक of one day (dialog). CL: Masala + Plain together. */
  /** Labels shown in the पत्रक (CL: Masala + Plain, FL: Spirit + Malt). */
  sheetList: HaPatrak[] = [];
  /** "10/12/2026" or "01/12/2026 से 10/12/2026 तक" */
  sheetTitle = '';
  sheetFrom = '';
  sheetTo = '';
  pdfBusy = false;

  constructor(private svc: HologramAccountService, private toast: ToastService) { }

  ngOnInit(): void {
    this.svc.context().subscribe({
      next: c => {
        this.ctx = c;
        if (!c?.Installed) return;
        this.unitId = c.Units?.length ? c.Units[0].UnitId : null;
        this.typeId = c.Types?.length ? c.Types[0].EALTypeId : null;
        this.reload();
      },
      error: () => this.ctx = { Installed: false }
    });
  }

  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  get types(): HaType[] { return this.ctx?.Types || []; }
  /** EAL type only (a supplier can have many labels). */
  typeLabel(t: HaType): string { return t.Name; }
  /** CL: बिना चस्पा वाले holograms are kept per category (Nip / Pint / Quart / Magnum). */
  get sizeWise(): boolean { return !!this.day?.SizeWise; }
  size(t: string): string { return this.sizeWise ? HologramAccountService.clSize(t) : HologramAccountService.packShort(t); }
  label(t: string): string { return HologramAccountService.packLabel(t); }
  /** Qts. / Pts. / Nps. like the paper sheet. */
  short(t: string): string { return HologramAccountService.packShort(t); }
  statusHi(s?: number): string { return HologramAccountService.statusHi(s ?? 0); }
  dmy(s?: string): string { return HologramAccountService.dmy(s); }
  /** Clicking a number box selects what is in it, so typing replaces it. */
  sel(e: Event): void { (e.target as HTMLInputElement)?.select?.(); }
  num(v: any): number { const n = Math.floor(Number(v)); return isNaN(n) || n < 0 ? 0 : n; }

  /** Unit / label type changed. */
  reload(): void { this.loadDay(); this.loadRegister(); }

  // ---------------------------------------------------------------- daily form
  loadDay(edit = false): void {
    if (!this.typeId || !this.date) return;
    if (this.date > this.today) { this.date = this.today; }
    this.loadingDay = true;
    this.svc.day({ ealTypeId: this.typeId, date: this.date, unitId: this.unitId }).subscribe({
      next: d => {
        this.day = d;
        this.loadingDay = false;
        this.lines = d.Lines.map(x => ({ ...x, OpeningUnaffixed: x.OpeningUnaffixed || 0, ReceivedQty: d.Received ? x.ReceivedQty || 0 : 0, DamagedUnaffixed: x.DamagedUnaffixed || 0 }));
        this.openingUnaffixed = d.OpeningUnaffixed;
        this.damagedUnaffixed = d.Existing?.DamagedUnaffixed ?? 0;
        this.damagedSerials = d.Existing?.DamagedSerials || '';
        this.remark = d.Existing?.Remark || '';
        this.missedRemark = '';
        this.tried = false;
        this.openEdit = false;
        this.mode = !d.Existing ? 'new' : (edit && d.Editable ? 'edit' : 'view');
      },
      error: err => { this.loadingDay = false; this.day = null; this.toast.show(err?.error?.message || 'लोड नहीं हो सका।', { class: 'danger' }); }
    });
  }

  /** Jump to the first date after the last entry. */
  goNext(): void { if (this.day?.NextDate) { this.date = this.day.NextDate; this.loadDay(); } }
  pick(d: HaDayRow): void { this.date = d.Date; this.loadDay(); this.top(); }
  /** Open a saved day for correction. */
  editDay(date: string): void { this.date = date; this.loadDay(true); this.top(); }
  cancelEdit(): void { this.loadDay(); }
  /** Back to today's (or the next) new entry. */
  newEntry(): void { this.date = this.today; this.loadDay(); }
  private top(): void { if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' }); }

  get received(): number { return this.day?.Received || 0; }
  get ranges(): HaRange[] { return this.day?.ReceivedRanges || []; }
  get locked(): boolean { return !!this.day?.OpeningLocked; }
  get missed(): string[] { return this.day?.MissedDates || []; }
  get editable(): boolean { return !!this.day?.Editable; }
  closeAff(l: FormLine): number { return l.OpeningAffixed + l.Affixed - l.Dispatched - l.Damaged; }
  sum(k: 'OpeningAffixed' | 'Affixed' | 'Dispatched' | 'Damaged' | 'OpeningUnaffixed' | 'ReceivedQty' | 'DamagedUnaffixed'): number { return this.lines.reduce((s, l) => s + (l[k] || 0), 0); }
  get closeAffTotal(): number { return this.lines.reduce((s, l) => s + this.closeAff(l), 0); }
  /** CL: closing unaffixed of one size. */
  closeUnL(l: FormLine): number { return l.OpeningUnaffixed + l.ReceivedQty - l.Affixed - l.DamagedUnaffixed; }
  get openUnTotal(): number { return this.sizeWise ? this.sum('OpeningUnaffixed') : this.openingUnaffixed; }
  get dmgUnTotal(): number { return this.sizeWise ? this.sum('DamagedUnaffixed') : this.damagedUnaffixed; }
  get closeUn(): number { return this.openUnTotal + this.received - this.sum('Affixed') - this.dmgUnTotal; }
  get total(): number { return this.sum('OpeningAffixed') + this.openUnTotal + this.received; }
  /** Nothing happened that day → reason needed. */
  get needReason(): boolean { return this.tried && this.nothing && this.remark.trim().length < 3; }
  get nothing(): boolean { return this.received === 0 && this.dmgUnTotal === 0 && this.sum('Affixed') + this.sum('Dispatched') + this.sum('Damaged') === 0; }

  /** Reason for the days left out: its own box, else the टिप्पणी of this entry. */
  get missedReason(): string { return (this.missedRemark.trim() || this.remark.trim()); }

  get problem(): string {
    if (!this.typeId) return 'लेबल प्रकार चुनें।';
    if (!this.day) return 'तारीख चुनें।';
    if (this.day.Message) return this.day.Message;
    if (this.missed.length && this.missedReason.length < 3) return `${this.missed.length} दिन की प्रविष्टि नहीं हुई है – उनका कारण लिखें।`;
    const bad = this.lines.find(l => this.closeAff(l) < 0);
    if (bad) return `${this.short(bad.PackSizeType)}: होलोग्राम युक्त मदिरा प्रदाय + विकृत एवं नष्ट, बोतल में चस्पा होलोग्राम की मात्रा से अधिक है।`;
    if (this.sizeWise && this.sum('ReceivedQty') !== this.received)
      return `प्राप्त होलोग्राम ${this.received} हैं – इन्हें Nip / Pint / Quart में बाँटें (अभी ${this.sum('ReceivedQty')} बाँटे गए)।`;
    const badUn = this.sizeWise ? this.lines.find(l => this.closeUnL(l) < 0) : undefined;
    if (badUn) return `${this.size(badUn.PackSizeType)}: बिना चस्पा वाले होलोग्राम की मात्रा कम पड़ रही है – चस्पा किए + नष्ट, प्रारंभिक + प्राप्त से अधिक है।`;
    if (this.closeUn < 0) return 'बिना चस्पा वाले होलोग्राम की मात्रा कम पड़ रही है – बोतल पर चस्पा किए गए होलोग्राम की मात्रा जाँचें।';
    if (this.dmgUnTotal > 0 && !this.damagedSerials.trim()) return 'बिना चस्पा नष्ट होलोग्राम के सिरियल नं. लिखें।';
    if (this.tried && this.nothing && this.remark.trim().length < 3) return 'इस दिन कोई लेन-देन नहीं है – टिप्पणी में कारण लिखें (जैसे: अवकाश / उत्पादन बंद)।';
    return '';
  }

  save(): void {
    this.tried = true;
    if (this.problem) { this.toast.show(this.problem, { class: 'warning' }); return; }
    this.saving = true;
    this.svc.saveDay({
      BottlingUnitId: this.unitId, EALTypeId: this.typeId, Date: this.date,
      OpeningUnaffixed: this.openingUnaffixed, DamagedUnaffixed: this.damagedUnaffixed,
      DamagedSerials: this.damagedSerials.trim(), Remark: this.remark.trim(), MissedRemark: this.missedReason,
      Lines: this.lines.map(l => ({
        PackSizeId: l.PackSizeId, OpeningAffixed: l.OpeningAffixed, Affixed: l.Affixed, Dispatched: l.Dispatched, Damaged: l.Damaged,
        OpeningUnaffixed: l.OpeningUnaffixed, ReceivedQty: l.ReceivedQty, DamagedUnaffixed: l.DamagedUnaffixed
      }))
    }).subscribe({
      next: res => {
        this.saving = false;
        this.toast.show(res?.message || 'सहेजा गया।', { class: 'success' });
        this.loadDay();          // the saved day now shows as a summary (view), not as filled boxes
        this.loadRegister();
      },
      error: err => { this.saving = false; this.toast.show(err?.error?.message || 'सहेजा नहीं जा सका।', { class: 'danger' }); }
    });
  }

  // ---------------------------------------------------------------- register + पत्रक
  loadRegister(): void {
    if (!this.typeId || !this.from || !this.to || this.to < this.from) return;
    this.loadingReg = true;
    this.svc.patrak({ ealTypeId: this.typeId, from: this.from, to: this.to, unitId: this.unitId }).subscribe({
      next: p => { this.patrak = p; this.loadingReg = false; this.page = 1; },
      error: err => { this.patrak = null; this.loadingReg = false; this.toast.show(err?.error?.message || 'रजिस्टर लोड नहीं हो सका।', { class: 'danger' }); }
    });
  }

  get days(): HaDayRow[] { return [...(this.patrak?.Days || [])].reverse(); }   // newest first
  // register pagination: 10 days a page, newest first
  page = 1;
  readonly pageSize = 10;
  get pages(): number { return Math.max(1, Math.ceil(this.days.length / this.pageSize)); }
  get pageDays(): HaDayRow[] { const p = Math.min(this.page, this.pages); return this.days.slice((p - 1) * this.pageSize, p * this.pageSize); }
  /** At most 7 page buttons around the current page. */
  get pageNums(): number[] {
    const n = this.pages, p = Math.min(this.page, n), start = Math.max(1, Math.min(p - 3, n - 6));
    return Array.from({ length: Math.min(7, n) }, (_, i) => start + i);
  }

  /** Label types of the same group as the selected one: CL → Plain + Masala, FL → Spirit + Malt. */
  private groupTypes(): number[] {
    const cl = HologramAccountService.isCl(this.typeId);
    const ids = this.types.map(t => t.EALTypeId).filter(t => HologramAccountService.isCl(t) === cl && t !== 5);
    return ids.length ? ids : [this.typeId!];
  }

  /** पत्रक of one day. */
  dayPatrak(date: string, print = false): void { this.openSheet(date, date, print); }

  /** पत्रक of the whole period chosen in the register (से – तक). */
  rangePatrak(): void {
    if (!this.from || !this.to || this.to < this.from) { this.toast.show('सही अवधि चुनें।', { class: 'warning' }); return; }
    this.openSheet(this.from, this.to);
  }

  private openSheet(from: string, to: string, print = false): void {
    if (!this.typeId || !from || !to) return;
    forkJoin(this.groupTypes().map(t => this.svc.patrak({ ealTypeId: t, from, to, unitId: this.unitId }))).subscribe({
      next: list => {
        // a label with no entry at all in the period is left out (unless it is the selected one)
        this.sheetList = list.filter(p => p.EALTypeId === this.typeId || (p.Days || []).some(d => !d.Missing) || p.Lines.some(l => l.OpeningAffixed || l.ClosingAffixed));
        this.sheetFrom = from; this.sheetTo = to;
        this.sheetTitle = from === to ? this.dmy(from) : `${this.dmy(from)} से ${this.dmy(to)} तक`;
        if (print) this.printDay(); else this.showPatrak = true;
      },
      error: err => this.toast.show(err?.error?.message || 'पत्रक लोड नहीं हो सका।', { class: 'danger' })
    });
  }

  printDay(): void { if (this.sheetList.length) printHoloSheet(this.sheetList); }

  /** PDF of the पत्रक shown in the dialog (A4 landscape, more pages if long). */
  async pdfDay(): Promise<void> {
    const el = document.getElementById('hsPdf');
    if (!el || this.pdfBusy) return;
    this.pdfBusy = true;
    try {
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', windowWidth: Math.max(el.scrollWidth, 1100) });
      const pdf = new jsPDF('l', 'mm', 'a4');
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight(), m = 8;
      const w = pw - m * 2, pageH = ph - m * 2;
      const pxPerMm = canvas.width / w, sliceH = Math.floor(pageH * pxPerMm);
      for (let y = 0, i = 0; y < canvas.height; y += sliceH, i++) {
        const h = Math.min(sliceH, canvas.height - y);
        const part = document.createElement('canvas');
        part.width = canvas.width; part.height = h;
        part.getContext('2d')!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
        if (i > 0) pdf.addPage();
        pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', m, m, w, h / pxPerMm);
      }
      const name = (this.sheetList[0]?.SupplierName || 'Hologram').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 30);
      pdf.save(`Hologram_Patrak_${name}_${this.sheetFrom}${this.sheetTo !== this.sheetFrom ? '_' + this.sheetTo : ''}.pdf`);
    } catch {
      this.toast.show('PDF नहीं बन सका – प्रिंट में "Save as PDF" चुनें।', { class: 'danger' });
    } finally { this.pdfBusy = false; }
  }
}
