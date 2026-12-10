import { FileViewerService } from '../../../shared/services/file-viewer.service';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../core/services/toast.service';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { environment } from '../../../../environments/environment';
import {
  ApvHistoryRow, ApvLevel, ApvMy, ApvPerson, ApvStep, ApvTab, AuthPersonWorkflowService
} from '../services/auth-person-workflow.service';

/**
 * Verify Authorized Persons
 *  Workflow ON : each officer sees only his level's requests; Verify → next level (last level = Active),
 *                Return → supplier fixes and resubmits, Reject → last level only.
 *  Workflow OFF: one-step Verify / Reject (old behaviour).
 */
@Component({
  selector: 'app-verify-auth-persons',
  standalone: true,
  imports: [CommonModule, SidebarComponent, FormsModule],
  templateUrl: './verify-auth-persons.component.html',
  styleUrl: './verify-auth-persons.component.css'
})
export class VerifyAuthPersonsComponent implements OnInit {
  my: ApvMy | null = null;
  activeLevelId: number | null = null;
  tab: ApvTab = 'Pending';
  loading = false;
  items: ApvPerson[] = [];
  groupedByCompany: { [key: string]: ApvPerson[] } = {};

  isSupplierModalOpen = false;
  selectedSupplierName = '';
  selectedSupplierRequests: ApvPerson[] = [];

  remarks: { [id: number]: string } = {};
  busyId: number | null = null;
  historyOpen: { [id: number]: boolean } = {};
  history: { [id: number]: { Items: ApvHistoryRow[]; Steps: ApvStep[] } } = {};

  constructor(
    private wf: AuthPersonWorkflowService,
    private toastService: ToastService,
    public fileViewer: FileViewerService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void { this.loadContext(); }

  // ------------------------------------------------------------------ context
  get enabled(): boolean { return !!this.my?.Enabled; }

  /** Levels this user can open (admin: all). */
  get myLevels(): ApvLevel[] {
    const lv = this.my?.Levels || [];
    if (!this.enabled) return [];
    return this.my?.IsAdmin ? lv : lv.filter(l => (this.my?.MyLevelIds || []).includes(l.LevelId));
  }

  get activeLevel(): ApvLevel | undefined { return (this.my?.Levels || []).find(l => l.LevelId === this.activeLevelId); }

  get tabs(): ApvTab[] { return this.enabled ? ['Pending', 'Verified', 'Returned', 'Rejected'] : ['Pending', 'Verified', 'Rejected']; }

  get noAccess(): boolean { return this.enabled && this.myLevels.length === 0; }

  /** Workflow OFF: only Admin-type users verify (one step); level officers just see a notice. */
  get offForOfficer(): boolean { return !!this.my && !this.enabled && !this.my.IsAdmin && (this.my.MyLevelIds || []).length > 0; }

  loadContext(): void {
    this.wf.my().subscribe({
      next: (m) => {
        this.my = m;
        if (this.enabled) {
          const keep = this.myLevels.find(l => l.LevelId === this.activeLevelId);
          this.activeLevelId = keep ? keep.LevelId : (this.myLevels[0]?.LevelId ?? null);
        } else {
          this.activeLevelId = null;
        }
        this.load();
      },
      error: () => { this.my = { Installed: false, Enabled: false, IsAdmin: false, Levels: [], MyLevelIds: [] }; this.load(); }
    });
  }

  selectLevel(id: number): void { this.activeLevelId = id; this.tab = 'Pending'; this.load(); }
  selectTab(t: ApvTab): void { this.tab = t; this.load(); }

  // ------------------------------------------------------------------ list
  load(): void {
    if (this.noAccess || this.offForOfficer) { this.items = []; this.groupDataByCompany(); return; }
    this.loading = true;
    this.wf.queue(this.enabled ? this.activeLevelId : null, this.tab).subscribe({
      next: (res) => {
        const raw = res?.Items || [];
        this.items = raw.filter((x, i, all) => i === all.findIndex(t => t.AuthPersonId === x.AuthPersonId));
        this.groupDataByCompany();
        if (this.isSupplierModalOpen) {
          this.selectedSupplierRequests = this.groupedByCompany[this.selectedSupplierName] || [];
          if (this.selectedSupplierRequests.length === 0) this.closeSupplierModal();
        }
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.toastService.show(err?.error?.message || 'Could not load requests.', { class: 'danger' });
        this.cdr.detectChanges();
      }
    });
  }

  groupDataByCompany(): void {
    this.groupedByCompany = {};
    this.items.forEach(item => {
      const key = item.SupplierName || 'Unknown Supplier';
      (this.groupedByCompany[key] ||= []).push(item);
    });
  }

  getCompanyKeys(): string[] { return Object.keys(this.groupedByCompany); }

  openSupplierModal(companyKey: string): void {
    this.selectedSupplierName = companyKey;
    this.selectedSupplierRequests = this.groupedByCompany[companyKey] || [];
    this.isSupplierModalOpen = true;
  }

  closeSupplierModal(): void {
    this.isSupplierModalOpen = false;
    this.selectedSupplierName = '';
    this.selectedSupplierRequests = [];
  }

  getFileUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    return `${environment.fileBaseUrl || ''}${path}`;
  }

  // ------------------------------------------------------------------ actions
  get canReject(): boolean { return !this.enabled || !!this.activeLevel?.IsLast; }

  verifyText(): string {
    if (!this.enabled || this.activeLevel?.IsLast) return 'Verify & Activate';
    const lv = this.my?.Levels || [];
    const i = lv.findIndex(l => l.LevelId === this.activeLevelId);
    return `Verify → ${lv[i + 1]?.LevelName || 'next level'}`;
  }

  /** Return goes one level back (ADO → Section); the first level returns it to the supplier. */
  returnText(): string {
    if (!this.enabled) return 'Return to supplier';
    const lv = this.my?.Levels || [];
    const i = lv.findIndex(l => l.LevelId === this.activeLevelId);
    return i > 0 ? `Return to ${lv[i - 1].LevelName}` : 'Return to supplier';
  }

  act(p: ApvPerson, action: 'VERIFY' | 'RETURN' | 'REJECT'): void {
    const remark = (this.remarks[p.AuthPersonId] || '').trim();
    if (action !== 'VERIFY' && !remark) {
      this.toastService.show('Please write a remark (reason).', { class: 'danger' });
      return;
    }
    const label = action === 'VERIFY' ? this.verifyText() : action === 'RETURN' ? this.returnText() : 'Reject';
    if (!confirm(`${label} – ${p.AuthPersonName || p.PersonName}?`)) return;
    this.busyId = p.AuthPersonId;
    this.wf.action({ AuthPersonId: p.AuthPersonId, LevelId: this.enabled ? this.activeLevelId : null, Action: action, Remarks: remark || undefined })
      .subscribe({
        next: (res: any) => {
          this.busyId = null;
          delete this.remarks[p.AuthPersonId];
          this.toastService.show(res?.message || 'Saved.', { class: 'success' });
          this.load();
        },
        error: (err) => {
          this.busyId = null;
          this.toastService.show(err?.error?.message || 'Action failed.', { class: 'danger' });
          this.cdr.detectChanges();
        }
      });
  }

  toggleHistory(p: ApvPerson): void {
    const id = p.AuthPersonId;
    this.historyOpen[id] = !this.historyOpen[id];
    if (this.historyOpen[id] && !this.history[id]) {
      this.wf.history(id).subscribe({
        next: (h) => { this.history[id] = { Items: h?.Items || [], Steps: h?.Steps || [] }; this.cdr.detectChanges(); },
        error: () => { this.history[id] = { Items: [], Steps: [] }; this.cdr.detectChanges(); }
      });
    }
  }

  actionLabel(code: string): string {
    return ({
      SUBMITTED: 'Submitted by supplier', RESUBMITTED: 'Resubmitted by supplier', VERIFIED: 'Verified', SENT_BACK: 'Returned to previous level',
      RETURNED: 'Returned to supplier', REJECTED: 'Rejected'
    } as any)[code] || code;
  }

  actionClass(code: string): string {
    return ({ VERIFIED: 'bg-success', RETURNED: 'bg-warning text-dark', SENT_BACK: 'bg-warning text-dark', REJECTED: 'bg-danger', SUBMITTED: 'bg-primary', RESUBMITTED: 'bg-info text-dark' } as any)[code] || 'bg-secondary';
  }

  emptyText(): string {
    return ({ Pending: 'No pending requests at your level.', Verified: 'Nothing verified yet.', Returned: 'Nothing returned.', Rejected: 'Nothing rejected.' } as any)[this.tab];
  }
}
