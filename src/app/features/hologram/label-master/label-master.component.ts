import { Component, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { ToastService } from '../../../core/services/toast.service';
import { environment } from '../../../../environments/environment';

interface LmLabel { LabelId: number; SupplierId: number; SupplierName?: string; EALTypeId: number; EALTypeName?: string; LabelName: string; IsActive: boolean; UpdatedDate?: string; }
interface LmLookups { Installed: boolean; Suppliers: { SupplierId: number; SupplierName: string }[]; Types: { EALTypeId: number; Name: string }[]; }

/** Label Master – label names of every supplier per EAL type (Admin / Commissioner). */
@Component({
  selector: 'app-label-master',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent],
  styleUrls: ['../../../shared/styles/indent-ui.css'],
  styles: [`
.lm-filters { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.lm-filters .form-control { height: 34px; font-size: .84rem; width: auto; min-width: 200px; }
.lm-off td { color: #94a3b8; }
.lm-badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: .72rem; font-weight: 700; background: #dcfce7; color: #166534; }
.lm-badge.off { background: #e2e8f0; color: #475569; }
.lm-form { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.lm-form label { display: flex; flex-direction: column; gap: 4px; font-size: .78rem; font-weight: 600; color: #475569; margin: 0; }
.lm-form .full { grid-column: 1 / -1; }
.lm-dialog { width: min(620px, 96vw) !important; }
`],
  template: `
<div class="d-flex flex-nowrap ix-page">
  <div class="sidebar-container bg-white shadow-sm flex-shrink-0" style="width: 260px; min-width: 260px;">
    <app-sidebar></app-sidebar>
  </div>
  <div class="ix-main">
    <div class="ix-row ix-between">
      <div>
        <h4 class="ix-title"><i class="fa fa-tags"></i> Label Master</h4>
        <div class="ix-sub">Label names of each supplier for every label type (CL Plain / Masala, FL Spirit / Malt). Used on the Hologram Khapat Patrak.</div>
      </div>
      @if (lk?.Installed) { <button type="button" class="ix-btn" (click)="add()"><i class="fa fa-plus"></i> Add Label</button> }
    </div>

    @if (lk && !lk.Installed) {
      <div class="ix-banner ix-mt">Label Master is not installed yet. Ask the admin to run <b>Database/053_Label_Master_CL_Patrak.sql</b>.</div>
    }

    <div class="ix-card ix-mt">
      <div class="ix-card-head">
        <div class="lm-filters">
          <select class="form-control" [(ngModel)]="fSupplier" (ngModelChange)="load()">
            <option [ngValue]="null">All suppliers</option>
            @for (s of lk?.Suppliers || []; track s.SupplierId) { <option [ngValue]="s.SupplierId">{{ s.SupplierName }}</option> }
          </select>
          <select class="form-control" [(ngModel)]="fType" (ngModelChange)="load()">
            <option [ngValue]="null">All label types</option>
            @for (t of lk?.Types || []; track t.EALTypeId) { <option [ngValue]="t.EALTypeId">{{ t.Name }}</option> }
          </select>
          <input class="form-control" [(ngModel)]="q" placeholder="Search label name" />
        </div>
        <span class="ix-xs">{{ filtered.length }} labels</span>
      </div>
      <div class="ix-card-body">
        <table class="ix-table">
          <thead><tr><th>#</th><th>Supplier</th><th>Label Type</th><th>Label Name</th><th>Status</th><th>Updated</th><th></th></tr></thead>
          <tbody>
            @for (l of filtered; track l.LabelId; let i = $index) {
              <tr [class.lm-off]="!l.IsActive">
                <td>{{ i + 1 }}</td>
                <td>{{ l.SupplierName }}</td>
                <td>{{ l.EALTypeName }}</td>
                <td><b>{{ l.LabelName }}</b></td>
                <td><span class="lm-badge" [class.off]="!l.IsActive">{{ l.IsActive ? 'Active' : 'Inactive' }}</span></td>
                <td class="ix-xs">{{ l.UpdatedDate | date:'dd/MM/yyyy' }}</td>
                <td class="ix-right ix-nowrap">
                  <button type="button" class="ix-btn ghost sm" (click)="edit(l)">Edit</button>
                  <button type="button" class="ix-btn sm" [class.red]="l.IsActive" [class.green]="!l.IsActive" style="margin-left:6px" (click)="toggle(l)">{{ l.IsActive ? 'Deactivate' : 'Activate' }}</button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="7" style="text-align:center; padding:28px; color:#94a3b8;">{{ loading ? 'Loading…' : 'No labels found.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  </div>
</div>

@if (form) {
  <div class="ix-backdrop" (click)="form = null"></div>
  <div class="ix-dialog lm-dialog">
    <div class="ix-dialog-head">
      <h6>{{ form.LabelId ? 'Edit Label' : 'Add Label' }}</h6>
      <button type="button" class="ix-x" (click)="form = null">&times;</button>
    </div>
    <div class="ix-dialog-body">
      <div class="lm-form">
        <label class="full">Supplier
          <select class="form-control" [(ngModel)]="form.SupplierId">
            <option [ngValue]="0" disabled>Select supplier</option>
            @for (s of lk?.Suppliers || []; track s.SupplierId) { <option [ngValue]="s.SupplierId">{{ s.SupplierName }}</option> }
          </select>
        </label>
        <label>Label Type
          <select class="form-control" [(ngModel)]="form.EALTypeId">
            <option [ngValue]="0" disabled>Select type</option>
            @for (t of lk?.Types || []; track t.EALTypeId) { <option [ngValue]="t.EALTypeId">{{ t.Name }}</option> }
          </select>
        </label>
        <label>Status
          <select class="form-control" [(ngModel)]="form.IsActive">
            <option [ngValue]="true">Active</option><option [ngValue]="false">Inactive</option>
          </select>
        </label>
        <label class="full">Label Name
          <input class="form-control" maxlength="200" [(ngModel)]="form.LabelName" placeholder="e.g. SHOLAY MASALA" />
        </label>
      </div>
    </div>
    <div class="ix-dialog-foot">
      <button type="button" class="ix-btn ghost" (click)="form = null">Cancel</button>
      <button type="button" class="ix-btn green" [disabled]="saving" (click)="save()">{{ saving ? 'Saving…' : 'Save' }}</button>
    </div>
  </div>
}
`
})
export class LabelMasterComponent implements OnInit {
  private readonly base = `${environment.apiBaseUrl}/LabelMaster`;
  lk: LmLookups | null = null;
  list: LmLabel[] = [];
  loading = false;
  fSupplier: number | null = null;
  fType: number | null = null;
  q = '';
  form: { LabelId: number | null; SupplierId: number; EALTypeId: number; LabelName: string; IsActive: boolean } | null = null;
  saving = false;

  constructor(private http: HttpClient, private toast: ToastService, @Inject(PLATFORM_ID) private platformId: Object) { }

  private get h(): { headers: HttpHeaders } {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }) };
  }

  ngOnInit(): void {
    this.http.get<LmLookups>(`${this.base}/lookups`, this.h).subscribe({
      next: l => { this.lk = l; if (l.Installed) this.load(); },
      error: err => this.toast.show(err?.error?.message || 'Could not load.', { class: 'danger' })
    });
  }

  load(): void {
    this.loading = true;
    const p: string[] = [];
    if (this.fSupplier) p.push(`supplierId=${this.fSupplier}`);
    if (this.fType) p.push(`ealTypeId=${this.fType}`);
    this.http.get<LmLabel[]>(`${this.base}${p.length ? '?' + p.join('&') : ''}`, this.h).subscribe({
      next: l => { this.list = l || []; this.loading = false; },
      error: err => { this.list = []; this.loading = false; this.toast.show(err?.error?.message || 'Could not load labels.', { class: 'danger' }); }
    });
  }

  get filtered(): LmLabel[] {
    const q = this.q.trim().toLowerCase();
    return q ? this.list.filter(l => `${l.LabelName} ${l.SupplierName}`.toLowerCase().includes(q)) : this.list;
  }

  add(): void { this.form = { LabelId: null, SupplierId: this.fSupplier || 0, EALTypeId: this.fType || 0, LabelName: '', IsActive: true }; }
  edit(l: LmLabel): void { this.form = { LabelId: l.LabelId, SupplierId: l.SupplierId, EALTypeId: l.EALTypeId, LabelName: l.LabelName, IsActive: l.IsActive }; }

  save(): void {
    if (!this.form) return;
    if (!this.form.SupplierId || !this.form.EALTypeId || this.form.LabelName.trim().length < 2) {
      this.toast.show('Select supplier and label type, and enter the label name.', { class: 'warning' }); return;
    }
    this.saving = true;
    this.http.post<any>(this.base, this.form, this.h).subscribe({
      next: r => { this.saving = false; this.form = null; this.toast.show(r?.message || 'Saved.', { class: 'success' }); this.load(); },
      error: err => { this.saving = false; this.toast.show(err?.error?.message || 'Could not save.', { class: 'danger' }); }
    });
  }

  toggle(l: LmLabel): void {
    this.http.post<any>(`${this.base}/${l.LabelId}/active?active=${!l.IsActive}`, {}, this.h).subscribe({
      next: r => { this.toast.show(r?.message || 'Updated.', { class: 'success' }); this.load(); },
      error: err => this.toast.show(err?.error?.message || 'Could not update.', { class: 'danger' })
    });
  }
}
