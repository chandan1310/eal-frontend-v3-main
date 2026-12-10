import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { ToastService } from '../../../core/services/toast.service';
import { RootMasterService, RootRow, rootStatusText, rootStatusClass, rootLogText, durationText } from '../services/root-master.service';

/** Supplier: add transport roots, request a change, enter the new root after it is allowed. */
@Component({
  selector: 'app-root-master',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent],
  templateUrl: './root-master.component.html',
  styleUrls: ['./root-master.component.css']
})
export class RootMasterComponent implements OnInit {
  roots: RootRow[] = [];
  loading = false;
  saving = false;
  showForm = false;
  replacing: RootRow | null = null;          // entering the new root for this old one
  openId: number | null = null;               // card with history open
  changeFor: RootRow | null = null;
  changeReason = '';

  /** Fixed start of every root and the supplier's bottling units (To), from the API. */
  fixedFrom = '';
  minStops = 4;
  units: { UnitId: number; UnitName: string }[] = [];

  f = this.blank();

  statusText = rootStatusText;
  statusClass = rootStatusClass;
  logText = rootLogText;
  dur = durationText;

  constructor(private rm: RootMasterService, private toast: ToastService, private cdr: ChangeDetectorRef) { }

  ngOnInit(): void { this.loadOptions(); this.load(); }

  private loadOptions(): void {
    this.rm.formOptions().subscribe({
      next: (o) => {
        this.fixedFrom = o?.From || '';
        this.minStops = o?.MinStops || 4;
        this.units = o?.Units || [];
        this.f.FromPlace = this.fixedFrom;
        if (this.f.Stops.length < this.minStops) this.f.Stops = this.padStops(this.f.Stops);
        this.cdr.detectChanges();
      },
      error: (err) => { this.toast.show(err?.error?.message || 'Could not load the bottling plants.', { class: 'danger' }); }
    });
  }

  private padStops(list: string[]): string[] {
    const out = [...list];
    while (out.length < this.minStops) out.push('');
    return out;
  }

  private blank() {
    return { FromPlace: this.fixedFrom, ToPlace: '', DistanceKm: null as number | null, Hours: null as number | null, Minutes: null as number | null,
             Stops: this.padStops([]), Remarks: '' };
  }

  get activeRoots(): RootRow[] { return this.roots.filter(r => r.Status !== 'REPLACED'); }
  get oldRoots(): RootRow[] { return this.roots.filter(r => r.Status === 'REPLACED'); }

  load(): void {
    this.loading = true;
    this.rm.mine().subscribe({
      next: (rows) => { this.roots = rows || []; this.loading = false; this.cdr.detectChanges(); },
      error: (err) => { this.loading = false; this.toast.show(err?.error?.message || 'Could not load roots.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  newRoot(): void { this.replacing = null; this.f = this.blank(); this.showForm = true; }

  /** After "change allowed" (or a rejection): enter the new root, filled with the old one to edit. */
  enterNew(old: RootRow): void {
    this.replacing = old;
    this.f = {
      FromPlace: this.fixedFrom || old.FromPlace,
      ToPlace: this.units.some(u => u.UnitName === old.ToPlace) ? old.ToPlace : '',
      DistanceKm: Number(old.DistanceKm),
      Hours: Math.floor((old.DurationMinutes || 0) / 60), Minutes: (old.DurationMinutes || 0) % 60,
      Stops: this.padStops([...(old.Stops || [])]), Remarks: ''
    };
    this.showForm = true;
    setTimeout(() => document.getElementById('rmForm')?.scrollIntoView({ behavior: 'smooth' }));
  }

  cancelForm(): void { this.showForm = false; this.replacing = null; }

  /** One more box for a place on the way (first 4 are always there). */
  addStop(): void {
    if (this.f.Stops.length >= 30) { this.toast.show('Maximum 30 places on the way.', { class: 'danger' }); return; }
    this.f.Stops.push('');
    setTimeout(() => (document.getElementById('rmStop' + (this.f.Stops.length - 1)) as HTMLInputElement | null)?.focus());
  }
  /** Only boxes after the first 4 can be removed. */
  removeStop(i: number): void { if (i >= this.minStops) this.f.Stops.splice(i, 1); }
  trackIdx = (i: number) => i;

  get filledStops(): string[] { return this.f.Stops.map(s => (s || '').trim()).filter(s => s); }

  save(): void {
    const minutes = Number(this.f.Hours || 0) * 60 + Number(this.f.Minutes || 0);
    const stops = this.filledStops;
    const firstEmpty = this.f.Stops.slice(0, this.minStops).findIndex(s => !(s || '').trim());
    let msg = '';
    if (!this.f.ToPlace) msg = 'Please select the bottling plant (To).';
    else if (firstEmpty >= 0 || stops.length < this.minStops) msg = `Please enter at least ${this.minStops} places on the way (in order).`;
    else if (new Set(stops.map(s => s.toLowerCase())).size !== stops.length) msg = 'The same place is entered twice. Please check the places on the way.';
    else if (!this.f.DistanceKm || this.f.DistanceKm <= 0) msg = 'Please enter the distance in KM.';
    else if (minutes <= 0) msg = 'Please enter the travel time.';
    if (msg) { this.toast.show(msg, { class: 'danger' }); return; }

    this.saving = true;
    this.rm.create({
      FromPlace: this.fixedFrom, ToPlace: this.f.ToPlace, DistanceKm: Number(this.f.DistanceKm),
      DurationMinutes: minutes, Stops: stops, Remarks: this.f.Remarks?.trim() || '',
      ReplacesRootId: this.replacing?.RootId ?? null
    }).subscribe({
      next: (res) => {
        this.saving = false; this.showForm = false; this.replacing = null;
        this.toast.show(res?.message || 'Root saved.', { class: 'success' });
        this.load();
      },
      error: (err) => { this.saving = false; this.toast.show(err?.error?.message || 'Could not save the root.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  askChange(r: RootRow): void { this.changeFor = r; this.changeReason = ''; }

  sendChange(): void {
    const r = this.changeFor;
    if (!r || !this.changeReason.trim()) { this.toast.show('Please write why the root has to change.', { class: 'danger' }); return; }
    this.saving = true;
    this.rm.requestChange(r.RootId, this.changeReason.trim()).subscribe({
      next: (res) => { this.saving = false; this.changeFor = null; this.toast.show(res?.message || 'Change requested.', { class: 'success' }); this.load(); },
      error: (err) => { this.saving = false; this.toast.show(err?.error?.message || 'Could not send.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  toggle(r: RootRow): void { this.openId = this.openId === r.RootId ? null : r.RootId; }
}
