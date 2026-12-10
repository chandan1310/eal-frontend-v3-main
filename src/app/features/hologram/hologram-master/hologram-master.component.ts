import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { BoxListResult, HologramLogRow, HologramRule, HologramService } from '../services/hologram.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Hologram Management
 *  - Settings : one row per EAL type (table). "Edit" opens a side panel with the form.
 *  - Spools   : every spool in stock with its state.
 *  - History  : who changed what.
 * All values live in dbo.HologramMaster – supplier forms, Stock Entry and Assign Labels read them.
 */
@Component({
  selector: 'app-hologram-master',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent],
  templateUrl: './hologram-master.component.html',
  styleUrl: './hologram-master.component.css'
})
export class HologramMasterComponent implements OnInit {
  rows: HologramRule[] = [];
  installed = true;
  loading = false;
  canEdit = false;

  /** Side panel */
  edit: HologramRule | null = null;
  saving = false;

  tab: 'settings' | 'spools' | 'history' = 'settings';

  // spools
  spoolRes: BoxListResult | null = null;
  openBox: number | null = null;
  sLoading = false;
  sType: number | null = null;
  sState = 'all';
  sSearch = '';
  sPage = 1;
  readonly sSize = 25;

  // history
  history: HologramLogRow[] = [];
  historyInstalled = true;
  hLoading = false;
  hType: number | null = null;

  constructor(private hologram: HologramService, private toast: ToastService, private cdr: ChangeDetectorRef) { }

  ngOnInit(): void { this.load(); }

  // ------------------------------------------------------------------ summary
  get activeCount(): number { return this.rows.filter(r => r.IsActive).length; }
  get totalFreeSpools(): number { return this.rows.reduce((s, r) => s + (Number(r.SpoolsInStock) || 0), 0); }
  get totalFreeLabels(): number {
    return this.rows.reduce((s, r) => s + (Number(r.SpoolsInStock) || 0) * (Number(r.LabelsPerSpool) || 0), 0);
  }

  // ------------------------------------------------------------------ settings
  load(): void {
    this.loading = true;
    this.hologram.list().subscribe({
      next: res => {
        this.installed = !!res?.Installed;
        this.canEdit = !!res?.CanEdit;
        this.rows = (res?.Items || []).map(r => ({ ...r }));
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.loading = false;
        this.toast.show(err?.error?.message || 'Hologram settings could not be loaded.', { class: 'danger' });
        this.cdr.detectChanges();
      }
    });
  }

  openEdit(r: HologramRule): void { this.edit = { ...r }; }
  closeEdit(): void { if (!this.saving) this.edit = null; }

  labelsPerBox(r: HologramRule | null): number {
    return r ? (Number(r.LabelsPerSpool) || 0) * (Number(r.SpoolsPerBox) || 0) : 0;
  }

  /** Same text the supplier form shows. */
  ruleMsg(r: HologramRule): string {
    const mul = Number(r.ApplyMultiple) || 0;
    return mul > 1
      ? `Please enter a valid EAL quantity (minimum ${this.fmt(r.MinApplyQty)}, in multiples of ${this.fmt(mul)}).`
      : `Please enter a valid EAL quantity (minimum ${this.fmt(r.MinApplyQty)}).`;
  }

  /** First problem in the form, or '' when it can be saved. */
  get formError(): string {
    const r = this.edit;
    if (!r) return '';
    const nums = [r.MinApplyQty, r.ApplyMultiple, r.NextStartNo].map(Number);
    if (nums.some(n => !n || n <= 0 || !Number.isInteger(n))) return 'All numbers must be whole numbers greater than zero.';
    if (Number(r.MinApplyQty) % Number(r.ApplyMultiple) !== 0) return 'Supplier minimum must be a multiple of the "multiples of" value.';
    if (r.LastNumberInStock && Number(r.NextStartNo) <= Number(r.LastNumberInStock))
      return `Next start no. must be after ${this.fmt(r.LastNumberInStock)} (last number already in stock).`;
    return '';
  }

  save(): void {
    const r = this.edit;
    if (!r || this.formError) return;
    this.saving = true;
    this.hologram.update(r.EALTypeId, {
      SeriesPrefix: r.SeriesPrefix || null, LabelsPerSpool: Number(r.LabelsPerSpool), SpoolsPerBox: Number(r.SpoolsPerBox),
      MinApplyQty: Number(r.MinApplyQty), ApplyMultiple: Number(r.ApplyMultiple), NextStartNo: Number(r.NextStartNo),
      IsActive: !!r.IsActive, Remarks: r.Remarks || null
    }).subscribe({
      next: (res: any) => {
        this.saving = false; this.edit = null;
        this.toast.show(res?.message || 'Saved.', { class: 'success' });
        this.load();
      },
      error: err => {
        this.saving = false;
        this.toast.show(err?.error?.message || 'Could not save.', { class: 'danger' });
        this.cdr.detectChanges();
      }
    });
  }

  // ------------------------------------------------------------------ tabs
  setTab(t: 'settings' | 'spools' | 'history'): void {
    this.tab = t;
    if (t === 'spools' && !this.spoolRes) this.loadSpools();
    if (t === 'history') this.loadHistory();
  }

  refresh(): void {
    if (this.tab === 'settings') this.load();
    else if (this.tab === 'spools') this.loadSpools();
    else this.loadHistory();
  }

  // ------------------------------------------------------------------ spools
  get pages(): number { return Math.max(1, Math.ceil((this.spoolRes?.Total || 0) / this.sSize)); }

  get tiles() {
    const s = this.spoolRes?.Summary || { Boxes: 0, Free: 0, Part: 0, Full: 0 };
    return [
      { key: 'all', label: 'Total boxes (peti)', value: s.Boxes || 0 },
      { key: 'Free', label: 'Full available', value: s.Free || 0 },
      { key: 'Part', label: 'Partly used', value: s.Part || 0 },
      { key: 'Full', label: 'Fully used', value: s.Full || 0 }
    ];
  }

  stateText(s: string): string {
    return ({ Free: 'Available', Part: 'Partly used', Full: 'Fully used', Assigned: 'Assigned', Used: 'Issued' } as any)[s] || s;
  }

  toggleBox(id: number): void { this.openBox = this.openBox === id ? null : id; }

  setState(k: string): void { this.sState = k; this.sPage = 1; this.loadSpools(); }

  search(): void { this.sPage = 1; this.loadSpools(); }

  goPage(p: number): void { if (p < 1 || p > this.pages) return; this.sPage = p; this.loadSpools(); }

  loadSpools(): void {
    this.sLoading = true;
    this.openBox = null;
    this.hologram.boxes({
      ealTypeId: this.sType, state: this.sState === 'all' ? '' : this.sState,
      search: this.sSearch.trim(), page: this.sPage, pageSize: this.sSize
    }).subscribe({
      next: res => { this.spoolRes = res; this.sLoading = false; this.cdr.detectChanges(); },
      error: err => {
        this.sLoading = false;
        this.toast.show(err?.error?.message || 'Box list could not be loaded.', { class: 'danger' });
        this.cdr.detectChanges();
      }
    });
  }

  // ------------------------------------------------------------------ history
  loadHistory(): void {
    this.hLoading = true;
    this.hologram.history(this.hType).subscribe({
      next: res => {
        this.history = res?.Items || [];
        this.historyInstalled = res?.Installed !== false;
        this.hLoading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.hLoading = false;
        this.toast.show(err?.error?.message || 'History could not be loaded.', { class: 'danger' });
        this.cdr.detectChanges();
      }
    });
  }

  // ------------------------------------------------------------------ helpers
  fmt(v: any): string {
    const n = Number(v);
    return v === null || v === undefined || v === '' || isNaN(n) ? '—' : n.toLocaleString('en-IN');
  }

  show(v: any): string {
    if (v === null || v === undefined || v === '') return '—';
    if (v === true) return 'Yes';
    if (v === false) return 'No';
    const n = Number(v);
    return !isNaN(n) && String(v).trim() !== '' ? n.toLocaleString('en-IN') : String(v);
  }
}
