import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { ToastService } from '../services/toast.service';
import { HologramForm, HologramFormRow, HologramFormService } from '../services/hologram-form.service';

/**
 * Hologram Pradaay Form (CL + FL) – Distilleries Officer of the bottling plant.
 * CL: Masala / Plain × Bottle / Adha / Pav.  FL: Spirit × Bottle / Adha / Pav, Malt × 1000 ml / 750 ml
 * (FL uses the same fields: Masala* = Spirit, Plain* = Malt; see HologramForm.Kind).
 * After "Permit Received" the system prepares the form (supplier, challan, Masala / Plain, opening stock
 * from the Hologram Lekha). The officer fills the Bottle / Adha / Pav split, checks the opening stock, Verify.
 * The letter is shown in Hindi (HTML, so the Windows Hindi font is used) – Print / PDF from the same view.
 */
@Component({
  selector: 'app-hologram-forms',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent],
  templateUrl: './hologram-forms.component.html',
  styleUrls: ['./hologram-forms.component.css']
})
export class HologramFormsComponent implements OnInit {
  @ViewChild('letter') letterRef?: ElementRef<HTMLDivElement>;

  tab: 'pending' | 'verified' = 'pending';
  rows: HologramFormRow[] = [];
  pendingCount = 0;
  /** CL / FL of this login (from the API): shown in the page title – CL only, FL only, or both. */
  kinds: string[] = [];
  loading = false;

  form: HologramForm | null = null;     // open form
  original: HologramForm | null = null; // as loaded (to see if the opening stock was changed)
  showLetter = false;
  busy = false;

  constructor(private svc: HologramFormService, private toast: ToastService, private cdr: ChangeDetectorRef) { }

  ngOnInit(): void { this.load(); }

  setTab(t: 'pending' | 'verified'): void { this.tab = t; this.load(); }

  load(): void {
    this.loading = true;
    this.svc.list(this.tab).subscribe({
      next: (r) => { this.rows = r?.Items || []; this.pendingCount = r?.Pending || 0; this.kinds = r?.Kinds || []; this.loading = false; this.cdr.detectChanges(); },
      error: (err) => { this.loading = false; this.rows = []; this.toast.show(err?.error?.message || 'Could not load the forms.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  open(row: HologramFormRow, letter = false): void {
    this.svc.get(row.AppId).subscribe({
      next: (f) => {
        this.form = { ...f };
        this.original = { ...f };
        this.showLetter = letter || f.Verified;
        this.cdr.detectChanges();
      },
      error: (err) => this.toast.show(err?.error?.message || 'Could not open the form.', { class: 'danger' })
    });
  }

  close(): void { this.form = null; this.original = null; this.showLetter = false; }

  // ---- labels per kind (edit screen in English, letter in Hindi)
  get L() {
    const fl = this.form?.Kind === 'FL';
    return fl ? {
      a: 'Spirit', b: 'Malt (Beer)', aHi: 'स्प्रिट', bHi: 'माल्ट (बीयर)', liquorHi: 'विदेशी मदिरा',
      packA: ['Bottle 750 ml', 'Adha 375 ml', 'Pav 180 ml'], packB: ['1000 ml', '750 ml', ''],
      packAHi: ['बोतल', 'अद्धा', 'पाव'], packBHi: ['1000 मि.ली.', '750 मि.ली.', '']
    } : {
      a: 'Masala', b: 'Plain', aHi: 'मसाला', bHi: 'प्लेन', liquorHi: 'देशी मदिरा',
      packA: ['Bottle', 'Adha', 'Pav'], packB: ['Bottle', 'Adha', 'Pav'],
      packAHi: ['बोतल', 'अद्धा', 'पाव'], packBHi: ['बोतल', 'अद्धा', 'पाव']
    };
  }
  readonly slots = ['Bottle', 'Adha', 'Pav'];
  /** form field of group a|b, slot i (demand or opening stock) */
  key(g: 'a' | 'b', i: number, open = false): string { return (open ? 'Open' : '') + (g === 'a' ? 'Masala' : 'Plain') + this.slots[i]; }
  val(g: 'a' | 'b', i: number, open = false): number { return Number((this.form as any)?.[this.key(g, i, open)] || 0); }
  setVal(g: 'a' | 'b', i: number, v: any, open = false): void { (this.form as any)[this.key(g, i, open)] = v; }
  /** "बोतल 100 नग, अद्धा 50 नग, पाव 20 नग" for the letter */
  demandHi(g: 'a' | 'b'): { label: string; qty: string }[] {
    const labels = g === 'a' ? this.L.packAHi : this.L.packBHi;
    return labels.map((label, i) => ({ label, qty: this.num(this.val(g, i)), n: this.val(g, i) })).filter(x => x.label && x.n > 0);
  }
  /** Letter: only the groups / pack sizes that were filled (0 is left out). */
  get demandGroups(): { name: string; items: { label: string; qty: string }[] }[] {
    return (['a', 'b'] as const).map(g => ({ name: g === 'a' ? this.L.aHi : this.L.bHi, items: this.demandHi(g) })).filter(x => x.items.length);
  }
  /** Opening-stock table of the letter: groups with any stock, and pack rows with any stock. */
  get openGroups(): ('a' | 'b')[] { return (['a', 'b'] as const).filter(g => [0, 1, 2].some(i => this.val(g, i, true) > 0)); }
  get openRows(): number[] {
    const gs = this.openGroups;
    return [0, 1, 2].filter(i => gs.some(g => (g === 'a' ? this.L.packAHi : this.L.packBHi)[i] && this.val(g, i, true) > 0));
  }

  // ---- totals
  sum(a: number, b: number, c: number): number { return Number(a || 0) + Number(b || 0) + Number(c || 0); }
  get masalaSplit(): number { const f = this.form!; return this.sum(f.MasalaBottle, f.MasalaAdha, f.MasalaPav); }
  get plainSplit(): number { const f = this.form!; return this.sum(f.PlainBottle, f.PlainAdha, f.PlainPav); }
  /** Holograms asked for: up to the permit quantity (less is allowed), at least one in total. */
  get splitOk(): boolean {
    return !!this.form && this.masalaSplit <= this.form.MasalaTotal && this.plainSplit <= this.form.PlainTotal && this.masalaSplit + this.plainSplit > 0;
  }

  private openingChanged(): boolean {
    const a = this.form!, b = this.original!;
    return ['OpenMasalaBottle', 'OpenMasalaAdha', 'OpenMasalaPav', 'OpenPlainBottle', 'OpenPlainAdha', 'OpenPlainPav']
      .some(k => Number((a as any)[k] || 0) !== Number((b as any)[k] || 0));
  }

  verify(): void {
    const f = this.form;
    if (!f) return;
    if (!this.splitOk) {
      this.toast.show(`Enter the holograms required – up to the permit quantity: ${this.L.a} ${f.MasalaTotal.toLocaleString('en-IN')}, ${this.L.b} ${f.PlainTotal.toLocaleString('en-IN')}.`, { class: 'danger' });
      return;
    }
    const n = (v: any) => Math.max(0, Math.floor(Number(v || 0)));
    this.busy = true;
    this.svc.verify(f.AppId, {
      MasalaBottle: n(f.MasalaBottle), MasalaAdha: n(f.MasalaAdha), MasalaPav: n(f.MasalaPav),
      PlainBottle: n(f.PlainBottle), PlainAdha: n(f.PlainAdha), PlainPav: n(f.PlainPav),
      OpenMasalaBottle: n(f.OpenMasalaBottle), OpenMasalaAdha: n(f.OpenMasalaAdha), OpenMasalaPav: n(f.OpenMasalaPav),
      OpenPlainBottle: n(f.OpenPlainBottle), OpenPlainAdha: n(f.OpenPlainAdha), OpenPlainPav: n(f.OpenPlainPav),
      OpeningChanged: this.openingChanged(), Remarks: f.Remarks || ''
    }).subscribe({
      next: (r) => {
        this.busy = false;
        this.toast.show(r?.message || 'Form verified.', { class: 'success' });
        const appId = f.AppId;
        this.close();
        this.tab = 'verified';
        this.load();
        this.open({ AppId: appId, Verified: true } as HologramFormRow, true);
      },
      error: (err) => { this.busy = false; this.toast.show(err?.error?.message || 'Could not verify the form.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  // ---- letter: print / PDF (Hindi rendered by the browser)
  print(): void {
    const el = this.letterRef?.nativeElement;
    if (!el) return;
    const css = Array.from(document.querySelectorAll('style')).map(s => s.outerHTML).join('');
    const frame = document.createElement('iframe');
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(frame);
    const doc = frame.contentWindow!.document;
    doc.open();
    doc.write(`<html><head><title>Hologram Form</title>${css}<style>@page{size:A4;margin:0} html,body{margin:0;padding:0}`
      // A4 width: the on-screen 760px letter is wider than the printable area – let it fill the page instead.
      // margin 0 also removes the browser's date / URL header and footer.
      + `.hf-letter{width:auto!important;max-width:none!important;margin:0!important;padding:18mm 20mm!important;box-sizing:border-box!important}</style></head><body>${el.outerHTML}</body></html>`);
    doc.close();
    setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); setTimeout(() => frame.remove(), 1500); }, 300);
  }

  async pdf(): Promise<void> {
    const el = this.letterRef?.nativeElement;
    if (!el || !this.form) return;
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff' });
    const img = canvas.toDataURL('image/png');
    const pdf = new jsPDF('p', 'mm', 'a4');
    const w = 210 - 20, h = (canvas.height * w) / canvas.width;
    pdf.addImage(img, 'PNG', 10, 10, w, Math.min(h, 297 - 20));
    pdf.save(`Hologram_Form_${String(this.form.ApplicationNo || this.form.AppId).replace(/\//g, '_')}.pdf`);
  }

  // ---- Hindi helpers for the letter
  num(v: any): string { return v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('en-IN'); }
  dmy(v: any): string {
    if (!v) return '—';
    const d = new Date(v); if (isNaN(d.getTime())) return '—';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
}
