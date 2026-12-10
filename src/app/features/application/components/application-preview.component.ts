import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface PreviewField { label: string; value: any; }

export interface ApplicationPreviewData {
  title: string;
  company: PreviewField[];
  person: PreviewField[];
  photo?: string | null;
  purchaseOrders: { no: string; date?: any; type?: string; qty?: number }[];
  challans: { no: string; date?: any; amount?: number }[];
  demand: { type: string; qty: number }[];
  totalDemand: number;
  allowed?: number;
}

/**
 * Read-only summary shown before the supplier submits an application (FL / CL).
 * Opened from the separate Preview button. "Close" goes back to the form, "Submit" submits as before.
 */
@Component({
  selector: 'app-application-preview',
  standalone: true,
  imports: [CommonModule],
  template: `
@if (data) {
<div class="ap-backdrop" (click)="close.emit()"></div>
<div class="ap-modal" role="dialog" aria-modal="true">
  <div class="ap-head">
    <div>
      <div class="ap-kicker">Preview before submit</div>
      <h5>{{ data.title }}</h5>
    </div>
    <button type="button" class="ap-x" (click)="close.emit()" title="Close"><i class="fa fa-times"></i></button>
  </div>

  <div class="ap-body">
    <div class="ap-note"><i class="fa fa-info-circle me-1"></i> Please check every detail. After submit the application cannot be changed.</div>

    <section>
      <h6><span>1</span> Company details</h6>
      <div class="ap-grid">
        @for (f of data.company; track f.label) {
          <div class="ap-field"><small>{{ f.label }}</small><b>{{ show(f.value) }}</b></div>
        }
      </div>
    </section>

    <section>
      <h6><span>2</span> Authorised person</h6>
      <div class="ap-person">
        @if (data.photo) { <img [src]="data.photo" alt="Applicant photo"> }
        <div class="ap-grid flex-grow-1">
          @for (f of data.person; track f.label) {
            <div class="ap-field"><small>{{ f.label }}</small><b>{{ show(f.value) }}</b></div>
          }
        </div>
      </div>
    </section>

    <section>
      <h6><span>3</span> Purchase orders &amp; challans</h6>
      <div class="ap-two">
        <table class="ap-table">
          <thead><tr><th>PO number</th><th>Date</th><th class="r">Remaining EAL</th></tr></thead>
          <tbody>
            @for (p of data.purchaseOrders; track p.no) {
              <tr><td><b>{{ p.no }}</b>@if (p.type) { <small class="d-block">{{ p.type }}</small> }</td>
                <td>{{ p.date ? (p.date | date:'dd/MM/yyyy') : '-' }}</td><td class="r">{{ (p.qty || 0) | number }}</td></tr>
            } @empty { <tr><td colspan="3" class="muted">No purchase order selected</td></tr> }
          </tbody>
        </table>
        <table class="ap-table">
          <thead><tr><th>Challan number</th><th>Date</th><th class="r">Amount</th></tr></thead>
          <tbody>
            @for (c of data.challans; track c.no) {
              <tr><td><b>{{ c.no }}</b></td><td>{{ c.date ? (c.date | date:'dd/MM/yyyy') : '-' }}</td>
                <td class="r">₹ {{ (c.amount || 0) | number }}</td></tr>
            } @empty { <tr><td colspan="3" class="muted">No challan selected</td></tr> }
          </tbody>
        </table>
      </div>
    </section>

    <section>
      <h6><span>4</span> Demand</h6>
      <table class="ap-table">
        <thead><tr><th>EAL type</th><th class="r">EAL quantity</th></tr></thead>
        <tbody>
          @for (d of data.demand; track $index) {
            <tr><td>{{ d.type }}</td><td class="r"><b>{{ d.qty | number }}</b></td></tr>
          }
        </tbody>
        <tfoot>
          <tr><td>Total EAL applied</td><td class="r">{{ data.totalDemand | number }}</td></tr>
          @if (data.allowed) { <tr class="sub"><td>Allowed for selected PO / challan</td><td class="r">{{ data.allowed | number }}</td></tr> }
        </tfoot>
      </table>
    </section>
  </div>

  <div class="ap-foot">
    <button type="button" class="btn btn-outline-secondary" (click)="close.emit()" [disabled]="busy"><i class="fa fa-times me-1"></i> Close</button>
    <button type="button" class="btn btn-success px-4" (click)="confirm.emit()" [disabled]="busy">
      @if (busy) { <i class="fa fa-spinner fa-spin me-1"></i> Submitting… } @else { <i class="fa fa-check me-1"></i> Submit }
    </button>
  </div>
</div>
}
  `,
  styles: [`
    .ap-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.45); z-index: 1060; }
    .ap-modal { position: fixed; top: 4vh; left: 50%; transform: translateX(-50%); width: min(960px, 94vw); max-height: 92vh;
      background: #fff; border-radius: 14px; z-index: 1070; display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(15,23,42,.25); }
    .ap-head { display: flex; justify-content: space-between; align-items: center; padding: 16px 22px; border-bottom: 1px solid #e5e9f0; }
    .ap-kicker { font-size: 11px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; color: #0d6efd; }
    .ap-head h5 { margin: 2px 0 0; font-weight: 700; color: #0f294a; }
    .ap-x { width: 34px; height: 34px; border: 0; border-radius: 8px; background: #f1f4f9; color: #64748b; }
    .ap-body { overflow-y: auto; padding: 16px 22px; }
    .ap-note { background: #fff8e6; border: 1px solid #f5dfa6; color: #7a5200; border-radius: 8px; padding: 8px 12px; font-size: 13px; margin-bottom: 14px; }
    section { margin-bottom: 18px; }
    h6 { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; text-transform: uppercase; color: #0f294a; margin-bottom: 10px; }
    h6 span { width: 22px; height: 22px; border-radius: 50%; background: #0d6efd; color: #fff; font-size: 11px; display: inline-flex; align-items: center; justify-content: center; }
    .ap-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px 14px; }
    .ap-field { background: #f7f9fc; border: 1px solid #e8edf4; border-radius: 8px; padding: 7px 10px; min-width: 0; }
    .ap-field small { display: block; font-size: 11px; color: #6b7a90; }
    .ap-field b { display: block; font-size: 13px; color: #142033; word-break: break-word; }
    .ap-person { display: flex; gap: 14px; align-items: flex-start; }
    .ap-person img { width: 78px; height: 78px; border-radius: 10px; object-fit: cover; border: 1px solid #e3e8f0; }
    .ap-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .ap-table { width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #e5e9f0; border-radius: 8px; overflow: hidden; }
    .ap-table th { background: #f3f6fb; color: #475569; font-size: 11px; text-transform: uppercase; padding: 8px 10px; text-align: left; }
    .ap-table td { padding: 8px 10px; border-top: 1px solid #eef1f6; }
    .ap-table .r { text-align: right; }
    .ap-table small { color: #6b7a90; }
    .ap-table .muted { color: #94a3b8; text-align: center; }
    .ap-table tfoot td { background: #eef6ff; font-weight: 700; color: #0f294a; }
    .ap-table tfoot tr.sub td { background: #f7f9fc; font-weight: 500; color: #475569; }
    .ap-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 22px; border-top: 1px solid #e5e9f0; background: #fafbfd; border-radius: 0 0 14px 14px; }
    @media (max-width: 768px) { .ap-two { grid-template-columns: 1fr; } }
  `]
})
export class ApplicationPreviewComponent {
  @Input() data: ApplicationPreviewData | null = null;
  @Input() busy = false;
  @Output() close = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<void>();

  show(v: any): string {
    return v === null || v === undefined || String(v).trim() === '' ? '-' : String(v);
  }
}
