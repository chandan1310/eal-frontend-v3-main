import { Component, ElementRef, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { HologramLetterInfo, HologramLetterService } from '../services/hologram-letter.service';
import { ToastService } from '../../../core/services/toast.service';

export interface HologramLetterState { required: boolean; token: string | null; fileName?: string | null; }

/**
 * Hologram Pradaay letter – Apply New Application (FL), step "2. PO, Challan & Demand".
 * Shown only when the selected purchase orders are for an in-state plant (Bottling_Plant.IsUnderState).
 * The letter is made from the application (demand, challan, amount) and the opening stock of the supplier's
 * Hologram Patrak. Download the PDF → sign it with DSC → upload the signed PDF. Any change of quantity, PO or
 * challan asks for a new letter.
 */
@Component({
  selector: 'app-hologram-letter',
  standalone: true,
  imports: [CommonModule],
  styles: [`
:host { display: block; margin: 18px 0 20px; }
.hlx-card { position: relative; z-index: 1; display: flex; align-items: center; gap: 16px; text-align: left; background: #fff; border-radius: 14px;
  padding: 16px 20px; border: 1px solid #e3e8f0; border-left: 5px solid #f59e0b; box-shadow: 0 4px 16px rgba(15, 44, 89, .07); flex-wrap: wrap; }
.hlx-card.ok { border-left-color: #16a34a; }
.hlx-icon { width: 48px; height: 48px; border-radius: 12px; background: #fff7ed; color: #c2410c; display: flex; align-items: center; justify-content: center; font-size: 1.35rem; flex-shrink: 0; }
.hlx-card.ok .hlx-icon { background: #dcfce7; color: #15803d; }
.hlx-main { flex: 1; min-width: 240px; }
.hlx-head { display: flex; align-items: center; gap: 10px; }
.hlx-title { font-weight: 700; color: #0f2c59; font-size: 1.02rem; }
.hlx-badge { font-size: .7rem; font-weight: 700; padding: 2px 10px; border-radius: 999px; background: #fef3c7; color: #92400e; letter-spacing: .3px; }
.hlx-badge.ok { background: #dcfce7; color: #166534; }
.hlx-steps { display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.hlx-chip { display: inline-flex; align-items: center; gap: 6px; font-size: .78rem; color: #475569; background: #f1f5f9; border-radius: 999px; padding: 3px 12px 3px 4px; }
.hlx-chip b { width: 20px; height: 20px; border-radius: 50%; background: #cbd5e1; color: #fff; font-size: .7rem; display: inline-flex; align-items: center; justify-content: center; }
.hlx-chip.done { background: #ecfdf5; color: #166534; }
.hlx-chip.done b { background: #16a34a; }
.hlx-sep { color: #94a3b8; }
.hlx-file { margin-top: 8px; font-size: .8rem; color: #166534; word-break: break-word; }
.hlx-file .fa-file-pdf-o { color: #dc2626; margin-right: 4px; }
.hlx-file span { color: #475569; }
.hlx-act { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hlx-btn { border-radius: 9px; font-weight: 600; padding: 7px 14px; display: inline-flex; align-items: center; gap: 6px; border: 1px solid transparent; }
.hlx-btn.ghost { background: #fff; border-color: #cfd8e3; color: #1f4f8b; }
.hlx-btn.ghost:hover { background: #f1f5fb; }
.hlx-btn.blue { background: #1f4f8b; color: #fff; }
.hlx-btn.blue:hover { background: #173f70; color: #fff; }
.hlx-btn.green { background: #16a34a; color: #fff; cursor: pointer; }
.hlx-btn.green:hover { background: #15803d; color: #fff; }
@media (max-width: 768px) { .hlx-act { width: 100%; } }
/* letter (Hindi) – same look as the paper form */
.hlx-off { position: fixed; left: -10000px; top: 0; }
.hlx-back { position: fixed; inset: 0; background: rgba(15, 23, 42, .45); z-index: 1050; }
.hlx-modal { position: fixed; top: 4vh; left: 50%; transform: translateX(-50%); width: min(860px, 96vw); max-height: 92vh; overflow: auto; background: #fff; border-radius: 12px; z-index: 1051; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
.hlx-modal-head { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #edf0f5; position: sticky; top: 0; background: #fff; }
.hlx-wrap { background: #e2e8f0; padding: 16px; }
.hl-letter { background: #fff; width: 760px; max-width: 100%; margin: 0 auto; padding: 36px 44px; color: #111; text-align: left;
  font-family: 'Nirmala UI', 'Mangal', 'Noto Sans Devanagari', 'Kokila', Arial, sans-serif; font-size: 15px; line-height: 1.75; }
.hl-company { text-align: center; font-size: 24px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; font-family: Arial, sans-serif; }
.hl-address { text-align: center; font-size: 16px; text-transform: uppercase; font-family: Arial, sans-serif; }
.hl-rule { border-top: 3px double #333; margin: 10px 0 6px; }
.hl-date { text-align: right; font-weight: 600; }
.hl-to { margin: 10px 0 14px 30px; }
.hl-to span { margin-left: 70px; }
.hl-subject { margin: 6px 0 4px 30px; }
.hl-body { text-align: justify; margin: 6px 0 6px 30px; text-indent: 70px; }
.hl-table { width: 85%; margin: 14px auto; border-collapse: collapse; text-align: center; }
.hl-table th, .hl-table td { border: 1px solid #333; padding: 6px 8px; height: 34px; }
.hl-table th { font-weight: 600; }
.hl-num { font-size: 16px; font-weight: 600; }
.hl-note { text-align: center; font-size: 12px; color: #444; margin-top: -8px; }
.hl-thanks { margin-left: 100px; }
.hl-foot { display: flex; justify-content: flex-end; margin-top: 28px; }
.hl-sign { text-align: center; }
.hl-sign span { display: inline-block; margin-top: 30px; }
`],
  template: `
@if (info?.Required) {
  <div class="hlx-card" [class.ok]="!!token">
    <div class="hlx-icon"><i class="fa" [ngClass]="token ? 'fa-check' : 'fa-file-text-o'"></i></div>
    <div class="hlx-main">
      <div class="hlx-head">
        <span class="hlx-title">Hologram Letter</span>
        <span class="hlx-badge" [class.ok]="!!token">{{ token ? 'Uploaded' : 'Pending' }}</span>
      </div>
      <div class="hlx-steps">
        <span class="hlx-chip" [class.done]="downloaded || !!token"><b>1</b> Download letter</span>
        <i class="fa fa-angle-right hlx-sep"></i>
        <span class="hlx-chip" [class.done]="!!token"><b>2</b> Sign with DSC &amp; upload</span>
      </div>
      @if (token) {
        <div class="hlx-file"><i class="fa fa-file-pdf-o"></i> {{ fileName }}@if (signer) { <span>· Signed by <b>{{ signer }}</b></span> }</div>
      }
    </div>
    <div class="hlx-act">
      <button type="button" class="btn btn-sm hlx-btn ghost" (click)="preview = true"><i class="fa fa-eye"></i> Preview</button>
      <button type="button" class="btn btn-sm hlx-btn blue" [disabled]="busy" (click)="downloadPdf()">
        <i class="fa" [ngClass]="busy ? 'fa-spinner fa-spin' : 'fa-download'"></i> Download PDF
      </button>
      @if (token) {
        <button type="button" class="btn btn-sm hlx-btn ghost" (click)="clear()"><i class="fa fa-refresh"></i> Change</button>
      } @else {
        <label class="btn btn-sm hlx-btn green mb-0" [class.disabled]="uploading">
          <i class="fa" [ngClass]="uploading ? 'fa-spinner fa-spin' : 'fa-upload'"></i> {{ uploading ? 'Checking…' : 'Upload Signed PDF' }}
          <input #fileInput type="file" accept="application/pdf,.pdf" hidden [disabled]="uploading" (change)="upload($event)" />
        </label>
      }
    </div>
  </div>

  <!-- the letter: rendered off-screen for the PDF, and in the preview -->
  <div class="hlx-off"><ng-container *ngTemplateOutlet="letterTpl; context: { ref: true }"></ng-container></div>

  @if (preview) {
    <div class="hlx-back" (click)="preview = false"></div>
    <div class="hlx-modal">
      <div class="hlx-modal-head">
        <b>Hologram Letter</b>
        <div>
          <button type="button" class="btn btn-sm btn-primary me-2" [disabled]="busy" (click)="downloadPdf()"><i class="fa fa-download me-1"></i> Download PDF</button>
          <button type="button" class="btn-close" (click)="preview = false"></button>
        </div>
      </div>
      <div class="hlx-wrap"><ng-container *ngTemplateOutlet="letterTpl; context: { ref: false }"></ng-container></div>
    </div>
  }
}

<ng-template #letterTpl let-ref="ref">
  <div class="hl-letter" #letterEl [attr.data-ref]="ref ? 'pdf' : null">
    <div class="hl-company">{{ company }}</div>
    <div class="hl-address">{{ addr }}</div>
    <div class="hl-rule"></div>
    <div class="hl-date">दिनांक {{ today }}</div>

    <div class="hl-to">प्रति,<br><span>आबकारी आयुक्त</span><br><span>(छत्तीसगढ़)</span><br><span>रायपुर (छ.ग.)</span></div>
    <div class="hl-subject"><b>विषय :–</b>&nbsp; होलोग्राम प्रदाय बाबत् ।</div>

    <p class="hl-body">
      निवेदन है कि मेसर्स <b>{{ company }}</b>, {{ addr }} को विदेशी मदिरा के {{ typeHi }} होलोग्राम <b>{{ n(qty) }}</b> नग की आवश्यकता है,
      जिसकी राशि <b>₹ {{ money(amount) }}/-</b> रूपये चालान क्रमांक <b>{{ challanNos || '—' }}</b> दिनांक <b>{{ challanDates || '—' }}</b>
      द्वारा जमा करा दी गई है ।
    </p>

    <table class="hl-table">
      <colgroup><col style="width:30%"><col style="width:35%"><col style="width:35%"></colgroup>
      <thead>
        <tr><th colspan="3">विदेशी मदिरा होलोग्राम का प्रारंभिक स्कंध (बोतलों की संख्या)</th></tr>
        <tr><th>बोतल का प्रकार</th><th>स्प्रिट</th><th>माल्ट (बीयर)</th></tr>
      </thead>
      <tbody>
        @for (c of categories; track c) {
          <tr><td>{{ c }}</td><td class="hl-num">{{ stock('Spirit', c) }}</td><td class="hl-num">{{ stock('Malt', c) }}</td></tr>
        }
        <tr><th>योग</th><th class="hl-num">{{ total('Spirit') }}</th><th class="hl-num">{{ total('Malt') }}</th></tr>
      </tbody>
    </table>
    @if (asOf) { <div class="hl-note">(होलोग्राम पत्रक दिनांक {{ asOf }} के अनुसार)</div> }

    <p class="hl-body">अतः श्रीमान जी से निवेदन है कि उपरोक्त होलोग्राम इस ईकाई को प्रदाय करने की कृपा करें ।</p>
    <p class="hl-thanks">धन्यवाद</p>

    <div class="hl-foot">
      <div class="hl-sign">भ व दी य<br>वास्ते, {{ company }}<br><span>प्रबंधक</span></div>
    </div>
  </div>
</ng-template>
`
})
export class HologramLetterComponent implements OnChanges, OnDestroy {
  /** Pur_OrderId of the selected purchase orders, comma separated. */
  @Input() poIds = '';
  @Input() ealTypeId: number | null = null;
  @Input() qty = 0;
  @Input() amount = 0;
  /** Selected challans as "no|dd/MM/yyyy" joined with ";". */
  @Input() challans = '';
  @Input() companyName = '';
  @Input() address = '';
  @Output() stateChange = new EventEmitter<HologramLetterState>();
  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;

  info: HologramLetterInfo | null = null;
  token: string | null = null;
  fileName: string | null = null;
  signer: string | null = null;
  downloaded = false;
  preview = false;
  busy = false;
  uploading = false;
  private timer: any;

  constructor(private svc: HologramLetterService, private toast: ToastService) { }

  ngOnChanges(ch: SimpleChanges): void {
    // the letter content changed → an uploaded letter no longer matches
    if (['poIds', 'ealTypeId', 'qty', 'amount', 'challans'].some(k => ch[k] && !ch[k].firstChange) && this.token) {
      this.clear();
      this.toast.show('Application changed – download the hologram letter again, sign it and upload.', { class: 'warning' });
    }
    if (ch['poIds'] || ch['ealTypeId']) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.loadInfo(), 250);
    }
  }
  ngOnDestroy(): void { clearTimeout(this.timer); }

  private loadInfo(): void {
    if (!this.poIds || !this.ealTypeId) { this.setInfo(null); return; }
    this.svc.info(this.poIds, this.ealTypeId).subscribe({
      next: i => this.setInfo(i),
      error: () => this.setInfo(null)
    });
  }
  private setInfo(i: HologramLetterInfo | null): void {
    this.info = i;
    this.emit();
  }
  private emit(): void { this.stateChange.emit({ required: !!this.info?.Required, token: this.token, fileName: this.fileName }); }

  clear(): void { this.token = null; this.fileName = null; this.signer = null; this.emit(); }

  // ---- letter data
  get company(): string { return this.companyName || this.info?.SupplierName || ''; }
  get addr(): string { return this.address || this.info?.SupplierAddress || ''; }
  get typeHi(): string { return this.ealTypeId === 2 ? 'माल्ट (बीयर)' : 'स्प्रिट'; }
  get today(): string { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; }
  private get chList(): { no: string; date: string }[] {
    return (this.challans || '').split(';').map(x => x.split('|')).filter(x => x[0]).map(x => ({ no: x[0], date: x[1] || '' }));
  }
  get challanNos(): string { return this.chList.map(c => c.no).join(', '); }
  get challanDates(): string { return Array.from(new Set(this.chList.map(c => c.date).filter(Boolean))).join(', '); }
  get asOf(): string {
    const d = [this.info?.SpiritAsOf, this.info?.MaltAsOf].filter(Boolean).sort().pop();
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
  }
  /** Bottle categories, same as the Hologram Patrak. */
  readonly categories = ['Nip', 'Pint', 'Quart', 'Magnum'];
  total(kind: 'Spirit' | 'Malt'): string {
    const m = (kind === 'Spirit' ? this.info?.Spirit : this.info?.Malt) || {};
    const v = this.categories.reduce((s, c) => s + Number(m[c] || 0), 0);
    return v > 0 ? v.toLocaleString('en-IN') : '—';
  }
  stock(kind: 'Spirit' | 'Malt', pack: string): string {
    const v = Number((kind === 'Spirit' ? this.info?.Spirit : this.info?.Malt)?.[pack] || 0);
    return v > 0 ? v.toLocaleString('en-IN') : '—';
  }
  n(v: any): string { return (Number(v) || 0).toLocaleString('en-IN'); }
  money(v: any): string { return (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); }

  // ---- PDF (Hindi rendered by the browser, then put into the PDF as an image)
  async downloadPdf(): Promise<void> {
    const el = document.querySelector('.hlx-off .hl-letter') as HTMLElement | null;
    if (!el) return;
    this.busy = true;
    try {
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff' });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const w = 210 - 20, h = (canvas.height * w) / canvas.width;
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, 10, w, Math.min(h, 297 - 20));
      pdf.save(`Hologram_Letter_${this.today.replace(/\//g, '-')}.pdf`);
      this.downloaded = true;
    } catch {
      this.toast.show('Could not make the PDF.', { class: 'danger' });
    } finally { this.busy = false; }
  }

  // ---- upload the DSC-signed PDF
  upload(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    if (!/\.pdf$/i.test(f.name)) { this.toast.show('Upload the signed PDF file.', { class: 'warning' }); input.value = ''; return; }
    this.uploading = true;
    this.svc.upload(f).subscribe({
      next: r => {
        this.uploading = false;
        this.token = r.Token; this.fileName = r.FileName || f.name; this.signer = r.SignerName || null;
        this.toast.show(r.message || 'Signed letter uploaded.', { class: 'success' });
        this.emit();
      },
      error: err => {
        this.uploading = false; input.value = '';
        this.toast.show(err?.error?.message || 'Upload failed.', { class: 'danger' });
      }
    });
  }
}
