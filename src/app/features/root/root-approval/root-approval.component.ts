import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { ToastService } from '../../../core/services/toast.service';
import { RootMasterService, RootRow, rootStatusText, rootStatusClass, rootLogText, durationText } from '../services/root-master.service';

type Tab = 'pending' | 'changes' | 'approved' | 'all';
type Act = 'APPROVE' | 'REJECT' | 'ALLOW_CHANGE' | 'DENY_CHANGE';

/** Additional Commissioner: approve / reject new roots, allow / deny root changes. */
@Component({
  selector: 'app-root-approval',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent],
  templateUrl: './root-approval.component.html',
  styleUrls: ['../root-master/root-master.component.css', './root-approval.component.css']
})
export class RootApprovalComponent implements OnInit {
  tab: Tab = 'pending';
  items: RootRow[] = [];
  counts = { Pending: 0, Changes: 0 };
  loading = false;
  busy = false;
  search = '';
  sel: RootRow | null = null;
  remark = '';

  statusText = rootStatusText;
  statusClass = rootStatusClass;
  logText = rootLogText;
  dur = durationText;

  constructor(private rm: RootMasterService, private toast: ToastService, private cdr: ChangeDetectorRef) { }

  ngOnInit(): void { this.load(); }

  setTab(t: Tab): void { if (this.tab !== t) { this.tab = t; this.sel = null; this.load(); } }

  get shown(): RootRow[] {
    const q = this.search.trim().toLowerCase();
    if (!q) return this.items;
    return this.items.filter(r => [r.SupplierName, r.RootNo, r.FromPlace, r.ToPlace, r.RootVia, ...(r.Stops || [])]
      .some(x => String(x || '').toLowerCase().includes(q)));
  }

  load(): void {
    this.loading = true;
    this.rm.review(this.tab).subscribe({
      next: (res) => {
        this.items = res?.Items || [];
        this.counts = { Pending: res?.Pending || 0, Changes: res?.Changes || 0 };
        if (this.sel) this.sel = this.items.find(x => x.RootId === this.sel!.RootId) || null;
        this.loading = false; this.cdr.detectChanges();
      },
      error: (err) => { this.loading = false; this.toast.show(err?.error?.message || 'Could not load roots.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  open(r: RootRow): void { this.sel = r; this.remark = ''; }

  /** "changed" mark for the old → new comparison. */
  diff(a: any, b: any): boolean { return a != null && String(a).trim().toLowerCase() !== String(b ?? '').trim().toLowerCase(); }

  act(a: Act): void {
    const r = this.sel;
    if (!r) return;
    if ((a === 'REJECT' || a === 'DENY_CHANGE') && !this.remark.trim()) {
      this.toast.show('Please write the reason.', { class: 'danger' });
      return;
    }
    this.busy = true;
    this.rm.decide(r.RootId, a, this.remark.trim()).subscribe({
      next: (res) => { this.busy = false; this.sel = null; this.toast.show(res?.message || 'Saved.', { class: 'success' }); this.load(); },
      error: (err) => { this.busy = false; this.toast.show(err?.error?.message || 'Could not save.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }
}
