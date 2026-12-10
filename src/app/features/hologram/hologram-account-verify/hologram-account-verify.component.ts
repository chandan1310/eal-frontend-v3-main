import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { ToastService } from '../../../core/services/toast.service';
import { HologramAccountService, HaAccount, HaDetail, HaPatrak } from '../services/hologram-account.service';
import { HologramAccountSheetComponent } from '../components/hologram-account-sheet.component';

type Tab = 'Submitted' | 'Verified' | 'Returned';

/** Verify Hologram Account – Excise officer / Admin / Commissioner checks the unit's statement: Verify or Return. */
@Component({
  selector: 'app-hologram-account-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, HologramAccountSheetComponent],
  template: `
<div class="d-flex flex-nowrap ix-page">
  <div class="sidebar-container bg-white shadow-sm flex-shrink-0" style="width: 260px; min-width: 260px;">
    <app-sidebar></app-sidebar>
  </div>
  <div class="ix-main">
    <h4 class="ix-title"><i class="fa fa-check-square"></i> होलोग्राम खपत पत्रक सत्यापन</h4>
    <div class="ix-sub">बॉटलिंग इकाई की दैनिक प्रविष्टियों की जाँच। सही हो तो सत्यापित करें, त्रुटि हो तो सुधार हेतु लौटाएँ। "माह का पत्रक" से पूरे माह का पत्रक देखें।</div>

    <div class="ix-card ix-mt">
      <div class="ix-card-head">
        <div class="hv-tabs">
          @for (t of tabs; track t) {
            <button type="button" [class.on]="tab === t" (click)="setTab(t)">{{ tabName(t) }}</button>
          }
        </div>
        <input class="form-control hv-search" [(ngModel)]="q" placeholder="सप्लायर / इकाई खोजें" />
      </div>
      <div class="ix-card-body">
        <table class="ix-table">
          <thead><tr><th>#</th><th>सप्लायर · इकाई</th><th>लेबल प्रकार</th><th>दिनांक</th><th class="ix-right">कुल होलोग्राम</th>
            <th class="ix-right">मदिरा प्रदाय</th><th class="ix-right">विकृत एवं नष्ट</th><th class="ix-right">शेष बचे होलोग्राम</th><th>{{ tab === 'Submitted' ? 'प्रस्तुत' : 'कार्यवाही' }}</th><th></th></tr></thead>
          <tbody>
            @for (a of filtered; track a.AccountId) {
              <tr class="ix-click" (click)="open(a)">
                <td>{{ a.AccountId }}</td>
                <td><b>{{ a.SupplierName }}</b><div class="ix-xs">{{ a.BottlingUnitName || '—' }}</div></td>
                <td>{{ a.EALTypeName }}</td>
                <td class="ix-nowrap">{{ a.PeriodFrom | date:'dd/MM/yyyy' }}@if (a.PeriodTo !== a.PeriodFrom) { – {{ a.PeriodTo | date:'dd/MM/yyyy' }} }
                  @if (a.IsNoEntry) { <div class="hv-noentry">प्रविष्टि नहीं – कारण: {{ a.Remark }}</div> }</td>
                <td class="ix-right">{{ a.Total | number }}</td>
                <td class="ix-right">{{ a.Dispatched | number }}</td>
                <td class="ix-right" [style.color]="(a.Damaged + a.DamagedUnaffixed) > 0 ? '#b91c1c' : ''">{{ a.Damaged + a.DamagedUnaffixed | number }}</td>
                <td class="ix-right">{{ a.ClosingAffixed + a.ClosingUnaffixed | number }}</td>
                <td class="ix-nowrap ix-xs">{{ (tab === 'Submitted' ? a.SubmittedDate : a.VerifiedDate) | date:'dd/MM/yyyy HH:mm' }}
                  @if (tab !== 'Submitted' && a.VerifiedByName) { <div>{{ a.VerifiedByName }}</div> }</td>
                <td class="ix-right"><button type="button" class="ix-btn sm">{{ tab === 'Submitted' ? 'जाँचें' : 'देखें' }}</button></td>
              </tr>
            } @empty {
              <tr><td colspan="10" style="text-align:center; padding:28px; color:#94a3b8;">{{ loading ? 'लोड हो रहा है…' : 'कोई विवरण नहीं।' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  </div>
</div>

@if (view) {
  <div class="ix-backdrop" (click)="close()"></div>
  <div class="ix-dialog hv-dialog">
    <div class="ix-dialog-head">
      <h6>{{ view.Account.SupplierName }} · होलोग्राम खपत पत्रक #{{ view.Account.AccountId }}</h6>
      <button type="button" class="ix-x" (click)="close()">&times;</button>
    </div>
    <div class="ix-dialog-body">
      <app-hologram-account-sheet [p]="monthP || viewP" [cl]="monthCl || viewCl"></app-hologram-account-sheet>
      @if (monthP?.Days?.length) {
        <div class="hv-days">
          @for (d of monthP?.Days || []; track d.Date) {
            @if (d.Missing || d.IsNoEntry) {
              <div><b>{{ dmy(d.Date) }}</b> – प्रविष्टि नहीं: {{ d.Missing ? 'कारण नहीं दिया गया' : d.Remark }}</div>
            }
          }
        </div>
      }
      @if (view.Account.Remark && !view.Account.IsNoEntry && !monthP) { <div class="hv-days">इकाई की टिप्पणी: {{ view.Account.Remark }}</div> }
      @if (view.CanVerify) {
        <label class="ix-label ix-mt">टिप्पणी @if (mode === 'RETURN') { <span class="text-danger">* क्या सुधार करना है</span> }</label>
        <textarea class="form-control" rows="2" maxlength="500" [(ngModel)]="remark" placeholder="सत्यापन हेतु वैकल्पिक, लौटाने हेतु आवश्यक"></textarea>
      }
    </div>
    <div class="ix-dialog-foot">
      <button type="button" class="ix-btn ghost" (click)="toggleMonth()">{{ monthP ? 'केवल यह दिन' : 'माह का पत्रक' }}</button>
      <button type="button" class="ix-btn ghost" (click)="print()"><i class="fa fa-print"></i> प्रिंट</button>
      <span style="flex:1"></span>
      @if (view.CanVerify) {
        <button type="button" class="ix-btn red" [disabled]="busy" (click)="act('RETURN')">सुधार हेतु लौटाएँ</button>
        <button type="button" class="ix-btn green" [disabled]="busy" (click)="act('VERIFY')">{{ busy ? 'सहेजा जा रहा है…' : 'सत्यापित करें' }}</button>
      } @else {
        <button type="button" class="ix-btn ghost" (click)="close()">बंद करें</button>
      }
    </div>
  </div>
}
`,
  styleUrls: ['../../../shared/styles/indent-ui.css'],
  styles: [`
.hv-tabs { display: inline-flex; background: #eef2f8; border-radius: 9px; padding: 3px; }
.hv-tabs button { border: 0; background: transparent; padding: 6px 16px; border-radius: 7px; font-size: .84rem; font-weight: 600; color: #475569; }
.hv-tabs button.on { background: #fff; color: #0f2c59; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.hv-search { width: 260px; height: 34px; font-size: .84rem; }
.hv-dialog { width: min(1100px, 96vw) !important; }
.hv-noentry { font-size: .74rem; color: #9a3412; white-space: normal; max-width: 260px; }
.hv-days { margin-top: 8px; font-size: .8rem; color: #9a3412; }
`]
})
export class HologramAccountVerifyComponent implements OnInit {
  readonly tabs: Tab[] = ['Submitted', 'Returned', 'Verified'];
  tab: Tab = 'Submitted';
  list: HaAccount[] = [];
  loading = false;
  q = '';
  view: HaDetail | null = null;
  viewP: HaPatrak | null = null;
  monthP: HaPatrak | null = null;
  /** CL entries: Masala + Plain together in the देशी मदिरा layout. */
  viewCl: HaPatrak[] | null = null;
  monthCl: HaPatrak[] | null = null;
  remark = '';
  mode: 'VERIFY' | 'RETURN' | null = null;
  busy = false;

  constructor(private svc: HologramAccountService, private toast: ToastService) { }

  ngOnInit(): void { this.load(); }

  tabName(t: Tab): string { return t === 'Submitted' ? 'जाँच हेतु लंबित' : t === 'Returned' ? 'सुधार हेतु लौटाए गए' : 'सत्यापित'; }
  setTab(t: Tab): void { this.tab = t; this.load(); }

  load(): void {
    this.loading = true;
    this.svc.queue(this.tab).subscribe({
      next: l => { this.list = l || []; this.loading = false; },
      error: err => { this.list = []; this.loading = false; this.toast.show(err?.error?.message || 'लोड नहीं हो सका।', { class: 'danger' }); }
    });
  }

  get filtered(): HaAccount[] {
    const q = this.q.trim().toLowerCase();
    return q ? this.list.filter(a => `${a.SupplierName} ${a.BottlingUnitName} ${a.EALTypeName}`.toLowerCase().includes(q)) : this.list;
  }

  open(a: HaAccount): void {
    this.remark = ''; this.mode = null;
    this.svc.detail(a.AccountId).subscribe({
      next: d => {
        this.view = d; this.viewP = HologramAccountService.patrakFromDetail(d); this.monthP = null; this.viewCl = null; this.monthCl = null;
        if (HologramAccountService.isCl(a.EALTypeId)) {
          const day = String(a.PeriodTo).slice(0, 10);
          this.loadCl(a, String(a.PeriodFrom).slice(0, 10), day, l => this.viewCl = l);
        }
      },
      error: err => this.toast.show(err?.error?.message || 'खुल नहीं सका।', { class: 'danger' })
    });
  }
  close(): void { if (!this.busy) this.view = null; }
  print(): void {
    const cl = this.monthCl || this.viewCl;
    if (cl?.length) { HologramAccountService.printCl(cl); return; }
    const p = this.monthP || this.viewP; if (p) HologramAccountService.printPatrak(p);
  }

  /** CL: both labels (Plain 3, Masala 4) of the supplier for the dates. */
  private loadCl(a: HaAccount, from: string, to: string, done: (l: HaPatrak[]) => void): void {
    forkJoin([3, 4].map(t => this.svc.patrak({ ealTypeId: t, unitId: a.BottlingUnitId ?? null, supplierId: a.SupplierId, from, to }))).subscribe({
      next: l => done(l),
      error: err => this.toast.show(err?.error?.message || 'पत्रक लोड नहीं हो सका।', { class: 'danger' })
    });
  }
  dmy(s?: string): string { return HologramAccountService.dmy(s); }

  /** Whole month of this entry (1st – entry date) for the same supplier, unit and label type. */
  toggleMonth(): void {
    if (this.monthP) { this.monthP = null; this.monthCl = null; return; }
    const a = this.view?.Account;
    if (!a) return;
    const to = String(a.PeriodTo).slice(0, 10);
    if (HologramAccountService.isCl(a.EALTypeId)) this.loadCl(a, to.slice(0, 8) + '01', to, l => this.monthCl = l);
    this.svc.patrak({ ealTypeId: a.EALTypeId, unitId: a.BottlingUnitId ?? null, supplierId: a.SupplierId, from: to.slice(0, 8) + '01', to }).subscribe({
      next: p => this.monthP = p,
      error: err => this.toast.show(err?.error?.message || 'पत्रक लोड नहीं हो सका।', { class: 'danger' })
    });
  }

  act(action: 'VERIFY' | 'RETURN'): void {
    if (!this.view) return;
    this.mode = action;
    if (action === 'RETURN' && this.remark.trim().length < 3) { this.toast.show('लौटाने का कारण लिखें।', { class: 'warning' }); return; }
    this.busy = true;
    this.svc.action(this.view.Account.AccountId, action, this.remark.trim()).subscribe({
      next: r => { this.busy = false; this.view = null; this.toast.show(r?.message || 'कार्यवाही पूर्ण।', { class: 'success' }); this.load(); },
      error: err => { this.busy = false; this.toast.show(err?.error?.message || 'सहेजा नहीं जा सका।', { class: 'danger' }); }
    });
  }
}
