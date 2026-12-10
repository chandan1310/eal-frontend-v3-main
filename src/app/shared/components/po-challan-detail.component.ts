import { ChangeDetectorRef, Component, HostListener, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';

/**
 * Small popup (cards) with a Purchase Order or Challan, limited to what the current application used.
 *
 *   <app-po-challan-detail #docView></app-po-challan-detail>
 *   <a class="pcd-link" (click)="docView.openPo(po.PurchaseOrderNo, officeAppId)">...</a>
 *   <a class="pcd-link" (click)="docView.openChallan(ch.ChallanNo, officeAppId)">...</a>
 */
@Component({
  selector: 'app-po-challan-detail',
  standalone: true,
  imports: [CommonModule],
  template: `
  @if (open) {
  <div class="pcd-backdrop" (click)="close()">
    <div class="pcd-modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
      <div class="pcd-head">
        <div class="pcd-head-icon"><i class="fa" [class.fa-file-text-o]="kind === 'po'" [class.fa-inr]="kind === 'challan'"></i></div>
        <div class="pcd-head-text">
          <div class="pcd-kicker">{{ kind === 'po' ? 'Purchase Order' : 'Challan' }}</div>
          <div class="pcd-number">{{ number || '-' }}</div>
        </div>
        <button type="button" class="pcd-x" (click)="close()" aria-label="Close">&times;</button>
      </div>

      <div class="pcd-body">
        @if (loading) {
          <p class="pcd-msg"><i class="fa fa-spinner fa-spin"></i> Loading...</p>
        } @else if (error) {
          <p class="pcd-msg pcd-err">{{ error }}</p>
        } @else {
          @if (appNo) {
            <div class="pcd-app"><i class="fa fa-file-o"></i> Application <b>{{ appNo }}</b></div>
          }

          <div class="pcd-stats">
            @for (st of stats; track st.label) {
              <div class="pcd-stat pcd-{{ st.tone }}">
                <span>{{ st.label }}</span>
                <b>{{ st.value }}</b>
              </div>
            }
          </div>

          <div class="pcd-cards">
            @for (r of info; track r.label) {
              <div class="pcd-card">
                <i class="fa {{ r.icon }}"></i>
                <div><span>{{ r.label }}</span><b>{{ r.value }}</b></div>
              </div>
            }
          </div>
        }
      </div>

      <div class="pcd-foot">
        <button type="button" class="pcd-btn" (click)="close()">Close</button>
      </div>
    </div>
  </div>
  }
  `,
  styles: [`
    :host { display: contents; }
    .pcd-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.45); z-index: 1060;
      display: flex; align-items: center; justify-content: center; padding: 16px; }
    .pcd-modal { background: #fff; border-radius: 14px; width: 100%; max-width: 560px; max-height: 90vh;
      display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(0,0,0,.25); overflow: hidden; }
    .pcd-head { display: flex; align-items: center; gap: 12px; padding: 16px 18px;
      background: linear-gradient(90deg, #1b3a6b, #24508f); color: #fff; }
    .pcd-head-icon { width: 42px; height: 42px; border-radius: 10px; background: rgba(255,255,255,.15);
      display: flex; align-items: center; justify-content: center; font-size: 20px; flex: 0 0 42px; }
    .pcd-head-text { flex: 1; min-width: 0; }
    .pcd-kicker { font-size: 12px; text-transform: uppercase; letter-spacing: .05em; opacity: .8; }
    .pcd-number { font-size: 18px; font-weight: 700; word-break: break-all; }
    .pcd-x { border: 0; background: transparent; color: #fff; font-size: 26px; line-height: 1; cursor: pointer; opacity: .85; }
    .pcd-x:hover { opacity: 1; }
    .pcd-body { padding: 16px 18px; overflow-y: auto; background: #f6f8fc; }
    .pcd-msg { margin: 20px 0; text-align: center; color: #6c757d; }
    .pcd-err { color: #dc3545; }
    .pcd-app { background: #fff; border: 1px solid #e3e9f4; border-radius: 10px; padding: 10px 12px; margin-bottom: 12px;
      color: #475569; font-size: 14px; }
    .pcd-app .fa { color: #2f5bd3; margin-right: 6px; }
    .pcd-app b { color: #1e3a6e; }
    .pcd-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 12px; }
    .pcd-stat { background: #fff; border-radius: 10px; padding: 12px; border: 1px solid #e3e9f4; border-top: 3px solid #94a3b8; }
    .pcd-stat span { display: block; font-size: 12px; color: #64748b; font-weight: 600; }
    .pcd-stat b { display: block; font-size: 20px; color: #0f172a; margin-top: 2px; }
    .pcd-blue { border-top-color: #2f5bd3; }
    .pcd-orange { border-top-color: #f59f00; }
    .pcd-green { border-top-color: #16a34a; }
    .pcd-green b { color: #15803d; }
    .pcd-cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .pcd-card { display: flex; gap: 10px; align-items: flex-start; background: #fff; border: 1px solid #e3e9f4;
      border-radius: 10px; padding: 10px 12px; }
    .pcd-card > .fa { width: 30px; height: 30px; border-radius: 8px; background: #eef3fc; color: #2f5bd3;
      display: flex; align-items: center; justify-content: center; flex: 0 0 30px; font-size: 14px; }
    .pcd-card span { display: block; font-size: 12px; color: #64748b; }
    .pcd-card b { display: block; font-size: 14px; color: #0f172a; font-weight: 600; word-break: break-word; }
    .pcd-foot { padding: 10px 18px; border-top: 1px solid #e5e7eb; text-align: right; background: #fff; }
    .pcd-btn { border: 1px solid #cbd5e1; background: #fff; border-radius: 8px; padding: 6px 18px; cursor: pointer; }
    .pcd-btn:hover { background: #f1f5f9; }
    @media (max-width: 520px) { .pcd-stats, .pcd-cards { grid-template-columns: 1fr; } }
  `]
})
export class PoChallanDetailComponent {
  open = false;
  loading = false;
  error = '';
  kind: 'po' | 'challan' = 'po';
  number = '';
  appNo = '';
  stats: { label: string; value: string; tone: string }[] = [];
  info: { label: string; value: string; icon: string }[] = [];

  private readonly api = environment.apiBaseUrl;

  constructor(private http: HttpClient, private cdr: ChangeDetectorRef, @Inject(PLATFORM_ID) private platformId: Object) { }

  @HostListener('document:keydown.escape')
  onEsc(): void { if (this.open) this.close(); }

  openPo(poNo: string, appId?: number | string): void {
    const no = (poNo || '').trim();
    if (!no || no === '-') return;
    this.start('po', no);
    this.http.get<any>(`${this.api}/PurchaseOrder/by-number`, { headers: this.headers(), params: { poNo: no } })
      .subscribe({
        next: res => {
          const po = res?.data ?? res ?? {};
          const mine = this.forApp(po.Allocations, appId);
          this.number = po.PurchaseOrderNo || no;
          this.appNo = mine?.EalApplicationNo || '';
          this.stats = [
            { label: 'PO Quantity', value: this.n(po.TotalEALQuantity), tone: 'blue' },
            appId != null && appId !== ''
              ? { label: 'Used here', value: mine ? this.n(mine.AllocatedEALQuantity) : '0', tone: 'orange' }
              : { label: 'Used', value: this.n(po.UsedEALQuantity), tone: 'orange' },
            { label: 'Remaining', value: this.n(po.RemainingEALQuantity), tone: 'green' }
          ];
          this.info = [
            { label: 'PO Date', value: this.date(po.PurchaseOrderDate), icon: 'fa-calendar' },
            { label: 'Valid Upto', value: this.date(po.ValidUpto), icon: 'fa-calendar-check-o' },
            { label: 'EAL Type', value: po.EALType || '-', icon: 'fa-tag' },
            { label: 'Supplier', value: po.SupplierName || '-', icon: 'fa-building-o' }
          ];
          this.done();
        },
        error: err => this.fail(err, 'Purchase Order details could not be loaded.')
      });
  }

  openChallan(challanNo: string, appId?: number | string): void {
    const no = (challanNo || '').trim();
    if (!no || no === '-') return;
    this.start('challan', no);
    this.http.get<any>(`${this.api}/Challan/details/${encodeURIComponent(no)}`, { headers: this.headers() })
      .subscribe({
        next: res => {
          const c = res?.data ?? res ?? {};
          const mine = this.forApp(c.Allocations, appId);
          const amount = this.num(c.ChallanAmount ?? c.Amount);
          const remaining = c.RemainingAmount != null ? this.num(c.RemainingAmount) : Math.max(0, amount - this.num(c.TotalUsedAmount));
          this.number = c.ChallanNo || no;
          this.appNo = mine?.EalApplicationNo || '';
          this.stats = [
            { label: 'Challan Amount', value: this.rs(amount), tone: 'blue' },
            appId != null && appId !== ''
              ? { label: 'Used here', value: this.rs(mine ? this.num(mine.Used_Amount) : 0), tone: 'orange' }
              : { label: 'Used', value: this.rs(this.num(c.TotalUsedAmount)), tone: 'orange' },
            { label: 'Remaining', value: this.rs(remaining), tone: 'green' }
          ];
          this.info = [
            { label: 'Challan Date', value: this.date(c.ChallanDate ?? c.CreatedAt), icon: 'fa-calendar' },
            { label: 'Supplier', value: c.SupplierName || '-', icon: 'fa-building-o' }
          ].filter(r => r.value !== '-');
          this.done();
        },
        error: err => this.fail(err, 'Challan details could not be loaded.')
      });
  }

  close(): void { this.open = false; this.cdr.detectChanges(); }

  /** The allocation row of the application being viewed (by AppId). */
  private forApp(list: any[], appId?: number | string): any {
    if (!Array.isArray(list) || appId == null || appId === '') return null;
    return list.find(a => String(a?.AppId) === String(appId)) || null;
  }

  private start(kind: 'po' | 'challan', no: string): void {
    this.kind = kind; this.open = true; this.loading = true; this.error = '';
    this.number = no; this.appNo = ''; this.stats = []; this.info = [];
    this.cdr.detectChanges();
  }

  private done(): void { this.loading = false; this.cdr.detectChanges(); }

  private fail(err: any, fallback: string): void {
    this.loading = false;
    this.error = err?.status === 404 ? 'Not found.' : (err?.error?.message || fallback);
    this.cdr.detectChanges();
  }

  private headers(): HttpHeaders {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  private num(v: any): number { const x = Number(v); return isNaN(x) ? 0 : x; }
  private n(v: any): string { return this.num(v).toLocaleString('en-IN'); }
  private rs(v: number): string { return '₹ ' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 }); }

  private date(v: any): string {
    if (!v) return '-';
    const d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
}
