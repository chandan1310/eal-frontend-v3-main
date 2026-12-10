import { Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { StockService } from '../services/stock.service';
import { ToastService } from '../../../core/services/toast.service';
import { IndentDetailComponent } from '../../indent/components/indent-detail.component';
import { HologramService, HologramRule, DEFAULT_HOLOGRAM } from '../../hologram/services/hologram.service';

interface DispatchRow {
  /** Indent line (one EAL type + one pack size) */
  IndentId: number;
  EALTypeId: number; Code: string; Name: string; Type: string;
  /** Pack size from the indent line; old indents (before 017) have none → Nashik picks it here */
  packSizeId: string; packSizeType: string; packFixed: boolean;
  /** true once Nashik typed the first label no. himself (else it follows the series automatically) */
  startEdited?: boolean;
  Approved: number; Sent: number; Balance: number;
  qty: number;
  /** Hologram Master: spools per box × labels per spool of this EAL type */
  labelsPerBox: number;
  /** First label number of the first box (pre-filled with the type's next number, can be changed) */
  startNo: number | null;
  // preview
  firstBox?: number; lastBox?: number; firstSerial?: number; lastSerial?: number;
}

/**
 * Nashik dispatch (the "Create New Stock Entry" tab of Stock Entry).
 *   1. pick an approved indent  → one row per indent line (EAL type + pack size) that still has boxes to send
 *   2. DC no., date, place; the pack size comes from the indent line (picked here only for old indents)
 *   3. box numbers and label serials are shown before saving (next free numbers)
 *   4. Save → POST Stock/createStock: one box per entry; spools per box, spool size and number series come from Hologram Master.
 * Manage Existing DC stays in the parent component.
 */
@Component({
  selector: 'app-dispatch-entry',
  standalone: true,
  imports: [CommonModule, FormsModule, IndentDetailComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../../../shared/styles/indent-ui.css'],
  styles: [`
.de-wrap { font-variant-numeric: tabular-nums; color: #1e293b; }
.de-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
.de-head h5 { margin: 0; font-weight: 700; color: #0f2c59; font-size: 1.05rem; }
.de-table-wrap { border: 1px solid #e5e9f0; border-radius: 12px; overflow: hidden; background: #fff; }
.de-table-wrap .ix-table td { padding: 14px 14px; }
.de-left { display: flex; flex-wrap: wrap; gap: 6px; }
.de-done { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px; padding: 12px 16px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.de-empty { text-align: center; padding: 50px 20px; color: #64748b; }
.de-empty i { font-size: 2rem; color: #cbd5e1; display: block; margin-bottom: 8px; }
/* modal */
.de-modal { width: min(760px, 95vw) !important; }
.de-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.de-modal .de-packsel { height: 32px; font-size: .82rem; padding: 2px 8px; min-width: 96px; }
.de-wrap .form-control, .de-modal .form-control { border-color: #d6dde8; border-radius: 8px; font-size: .9rem; height: 38px; }
.de-modal .form-control:focus { border-color: #1f4f8b; box-shadow: 0 0 0 3px rgba(31, 79, 139, .15); }
.de-modal .form-control.bad { border-color: #dc2626; }
.de-sum { background: #f4f7fc; border-radius: 10px; padding: 12px 14px; margin-top: 14px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; font-size: .84rem; }
.de-sum b { color: #0f2c59; font-size: 1.05rem; }
.de-err { color: #b91c1c; font-size: .8rem; margin-top: 10px; }
@media (max-width: 800px) { .de-fields { grid-template-columns: 1fr 1fr; } }
`],
  template: `
<div class="de-wrap">
  @if (lastSaved) {
    <div class="de-done">
      <div><b style="color:#166534"><i class="fa fa-check-circle"></i> {{ lastSaved.boxes }} box saved on DC {{ lastSaved.dc }}</b>
        <div class="ix-xs">Indent #{{ lastSaved.indent }} · box no. {{ lastSaved.firstBox }} – {{ lastSaved.lastBox }}</div></div>
      <div class="ix-row">
        <button type="button" class="ix-btn ghost sm" (click)="viewNo = lastSaved.indent">View indent</button>
        <button type="button" class="ix-x" (click)="lastSaved = null">&times;</button>
      </div>
    </div>
  }

  <div class="de-head">
    <div>
      <h5>Approved indents to dispatch</h5>
      <div class="ix-xs">Click <b>Dispatch</b> on an indent, enter the DC details and how many boxes you are sending.</div>
    </div>
    <button type="button" class="ix-btn ghost sm" (click)="loadIndents()"><i class="fa fa-refresh"></i> Refresh</button>
  </div>

  <div class="de-table-wrap">
    <table class="ix-table">
      <thead><tr><th>Indent</th><th>Boxes left to send</th><th>Sent</th><th>Promised by</th><th class="ix-right"></th></tr></thead>
      <tbody>
        @if (loadingIndents) {
          <tr><td colspan="5" class="de-empty">Loading…</td></tr>
        } @else {
          @for (i of openIndents; track i.IndentNo) {
            <tr>
              <td class="ix-nowrap">
                <b>#{{ i.IndentNo }}</b>@if (i.Priority === 'Urgent') { <span class="ix-urgent">URGENT</span> }
                <div class="ix-xs">{{ i.CreatedDate | date:'dd MMM yyyy' }}</div>
              </td>
              <td>
                <div class="de-left">
                  @for (x of leftItems(i); track x.IndentId) {
                    <span class="ix-item"><b>{{ x.ComponentCode }}</b><span class="ix-item-name">{{ x.ComponentName }}</span>@if (x.PackSizeType) { <span class="ix-pack">{{ x.PackSizeType }}</span> }<em>{{ x.BalanceBoxes }}</em></span>
                  }
                </div>
                <div class="ix-xs">{{ i.BalanceBoxes }} box · {{ indentLabels(i) | number }} labels</div>
              </td>
              <td class="ix-nowrap">
                <div class="ix-progress"><div [style.width.%]="i.TotalBoxes ? i.DispatchedBoxes * 100 / i.TotalBoxes : 0"></div></div>
                <div class="ix-xs">{{ i.DispatchedBoxes }} / {{ i.TotalBoxes }}</div>
              </td>
              <td class="ix-nowrap">
                @if (i.ExpectedDispatchDate) {
                  <span [style.color]="isLate(i) ? '#b91c1c' : ''">{{ i.ExpectedDispatchDate | date:'dd MMM yyyy' }}</span>
                  @if (isLate(i)) { <div class="ix-xs" style="color:#b91c1c">late</div> }
                } @else { <span class="ix-xs">—</span> }
              </td>
              <td class="ix-right ix-nowrap">
                <button type="button" class="ix-btn ghost sm" (click)="viewNo = i.IndentNo">View</button>
                <button type="button" class="ix-btn" style="margin-left:6px" (click)="open(i.IndentNo)"><i class="fa fa-truck"></i> Dispatch</button>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="5" class="de-empty"><i class="fa fa-inbox"></i>No approved indent is waiting.<br /><span class="ix-xs">Approve an indent on <b>Indent Request</b> first.</span></td></tr>
          }
        }
      </tbody>
    </table>
  </div>
</div>

<!-- ============ dispatch modal ============ -->
@if (modalOpen && indent) {
  <div class="ix-backdrop" (click)="close()"></div>
  <div class="ix-dialog de-modal">
    <div class="ix-dialog-head">
      <h6><i class="fa fa-truck"></i> Dispatch · Indent #{{ indent.IndentNo }} @if (indent.Priority === 'Urgent') { <span class="ix-urgent">URGENT</span> }</h6>
      <button type="button" class="ix-x" (click)="close()">&times;</button>
    </div>

    <div class="ix-dialog-body">
      <div class="de-fields">
        <div>
          <label class="ix-label">DC no. <span class="text-danger">*</span></label>
          <input class="form-control" [(ngModel)]="dcNo" maxlength="30" placeholder="DC/NSK/2240" [class.bad]="dcNo && !dcOk" />
        </div>
        <div>
          <label class="ix-label">Dispatch date <span class="text-danger">*</span></label>
          <input type="date" class="form-control" [(ngModel)]="entryDate" [max]="today" />
        </div>
        <div>
          <label class="ix-label">Place from <span class="text-danger">*</span></label>
          <select class="form-control" [(ngModel)]="placeId">
            @for (p of places; track p.Place_Id) { <option [value]="p.Place_Id">{{ p.Place_Name }}</option> }
          </select>
        </div>
      </div>

      <table class="ix-table" style="border:1px solid #e5e9f0; border-radius:10px; border-collapse:separate; border-spacing:0; overflow:hidden">
        <thead><tr><th>EAL type</th><th>Pack size</th><th class="ix-right">Left</th><th style="width:150px">Send now</th><th style="width:150px">First label no.</th><th>Box no. · Labels</th></tr></thead>
        <tbody>
          @for (r of rows; track r.IndentId) {
            <tr>
              <td><div class="ix-type"><span class="ix-code">{{ r.Code }}</span><div><b>{{ r.Name }}</b><div class="ix-xs">{{ r.Type }}</div></div></div></td>
              <td>
                @if (r.packFixed) {
                  <span class="ix-pack" style="margin-left:0" title="Pack size asked in the indent">{{ r.packSizeType }}</span>
                } @else {
                  <select class="form-control de-packsel" [ngModel]="r.packSizeId" (ngModelChange)="setPack(r, $event)" [class.bad]="r.qty > 0 && !r.packSizeId"
                    title="Old indent without pack size – choose it">
                    <option value="">Select</option>
                    @for (p of packSizes; track p.packsizeId) { <option [value]="p.packsizeId">{{ p.packsizeType }}</option> }
                  </select>
                }
              </td>
              <td class="ix-right"><b>{{ r.Balance }}</b></td>
              <td>
                @if (r.Balance > 0) {
                  <div class="ix-stepper" [class.has]="r.qty > 0">
                    <button type="button" (click)="setQty(r, r.qty - 1)">−</button>
                    <input type="number" min="0" [max]="r.Balance" [ngModel]="r.qty" (ngModelChange)="setQty(r, $event)" />
                    <button type="button" (click)="setQty(r, r.qty + 1)">+</button>
                  </div>
                } @else { <span class="ix-status st-done">Done</span> }
              </td>
              <td>
                @if (r.Balance > 0) {
                  <input type="number" class="form-control form-control-sm ix-mono" min="1" [ngModel]="r.startNo"
                    (ngModelChange)="setStart(r, $event)" [disabled]="!r.qty" title="First label number of the first box (from Hologram Master, can be changed)" />
                }
              </td>
              <td class="ix-mono ix-xs">@if (r.qty && r.firstBox) {
                  Box {{ r.firstBox }}@if (r.lastBox !== r.firstBox) { – {{ r.lastBox }} }
                  <div>{{ r.firstSerial }} – {{ r.lastSerial }}</div>
                  <div class="ix-xs">{{ r.labelsPerBox / labelsPerSpoolFor(r.EALTypeId) }} spools × {{ labelsPerSpoolFor(r.EALTypeId) | number }} per box</div>
                } @else { — }</td>
            </tr>
          }
        </tbody>
      </table>

      <div class="de-sum">
        <div><b>{{ totalQty }} box</b> · {{ totalLabels | number }} labels</div>
        @if (totalQty && preview) {
          <div class="ix-xs">Box no. <span class="ix-mono">{{ preview.firstBox }} – {{ preview.firstBox + totalQty - 1 }}</span>
            · Label numbers per EAL type are shown in the table (own series per type, Hologram Master)</div>
        }
      </div>

      <div class="ix-mt">
        <label class="ix-label">Remark (optional)</label>
        <input class="form-control" [(ngModel)]="remark" maxlength="100" placeholder="e.g. Vehicle MH15 AB 1234" />
      </div>

      @if (problem) { <div class="de-err"><i class="fa fa-exclamation-circle"></i> {{ problem }}</div> }
    </div>

    <div class="ix-dialog-foot">
      <button type="button" class="ix-btn ghost" (click)="fillAll()">Send all</button>
      <span style="flex:1"></span>
      <button type="button" class="ix-btn ghost" (click)="close()" [disabled]="saving">Cancel</button>
      <button type="button" class="ix-btn green" (click)="save()" [disabled]="!canSave">{{ saving ? 'Saving…' : 'Save dispatch' }}</button>
    </div>
  </div>
}

<app-indent-detail [indentNo]="viewNo" (closed)="viewNo = null"></app-indent-detail>
`
})
export class DispatchEntryComponent implements OnInit {
  today = this.iso(new Date());
  fy = '';

  openIndents: any[] = [];
  loadingIndents = false;
  indentNo = '';
  rows: DispatchRow[] = [];

  places: any[] = [];
  packSizes: any[] = [];
  dcNo = '';
  entryDate = this.today;
  placeId = '';
  /** default for old indent lines without pack size */
  defaultPackSizeId = '';
  remark = '';

  preview: { firstBox: number; firstSerial: number } | null = null;
  modalOpen = false;
  saving = false;
  lastSaved: any = null;
  viewNo: string | null = null;

  /** Hologram Master rows (spool size, spools per box, next number per EAL type). */
  hologramRules: HologramRule[] = [];

  constructor(private stock: StockService, private toast: ToastService, private route: ActivatedRoute,
    private hologram: HologramService) {}

  ngOnInit(): void {
    const d = new Date();
    const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
    this.fy = `${y}-${y + 1}`;
    this.hologram.rules(true).subscribe(r => {
      this.hologramRules = r || [];
      this.loadIndents(this.route.snapshot.queryParamMap.get('indent') || '');  // ?indent=013 opens its dispatch form
    });
    this.stock.placefrom().subscribe({
      next: (p: any[]) => {
        this.places = p || [];
        const nashik = this.places.find(x => /nashik|nasik/i.test(x.Place_Name || ''));
        this.placeId = String((nashik || this.places[0])?.Place_Id ?? '');
      }
    });
    this.stock.getPackSizes().subscribe({
      next: (p: any[]) => {
        this.packSizes = p || [];
        // spools per box now come from Hologram Master; pack size is still stored with the box
        const nine = this.packSizes.find(x => Number(x.NoOfBottles) === 9);
        this.defaultPackSizeId = nine ? String(nine.packsizeId) : (this.packSizes.length === 1 ? String(this.packSizes[0].packsizeId) : '');
        this.rows.forEach(r => { if (!r.packFixed && !r.packSizeId) r.packSizeId = this.defaultPackSizeId; });
      }
    });
  }

  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  loadIndents(select = ''): void {
    this.loadingIndents = true;
    this.stock.indentsOpenForDispatch().subscribe({
      next: list => {
        this.openIndents = Array.isArray(list) ? list : [];
        this.loadingIndents = false;
        if (select && this.openIndents.some(i => i.IndentNo === select)) this.open(select);
      },
      error: () => { this.openIndents = []; this.loadingIndents = false; }
    });
  }

  get indent(): any { return this.openIndents.find(i => i.IndentNo === this.indentNo) || null; }

  pick(no: string): void {
    this.indentNo = no;
    const ind = this.indent;
    this.rows = (ind?.Items || []).filter((x: any) => x.EALTypeId).map((x: any) => {
      const approved = x.ApprovedBoxQty ?? x.BoxQty;
      const sent = Math.min(x.DispatchedBoxes, approved);
      const fixed = !!x.PackSizeId;
      return {
        IndentId: Number(x.IndentId),
        packSizeId: fixed ? String(x.PackSizeId) : this.defaultPackSizeId,
        packSizeType: x.PackSizeType || '', packFixed: fixed,
        EALTypeId: Number(x.EALTypeId), Code: x.ComponentCode, Name: x.ComponentName, Type: x.ComponentType,
        Approved: approved, Sent: sent, Balance: x.BalanceBoxes, qty: x.BalanceBoxes,
        labelsPerBox: this.labelsPerBoxFor(x.EALTypeId),
        startNo: this.ruleFor(x.EALTypeId).NextStartNo ?? null
      } as DispatchRow;
    });
    this.refreshPreview();
  }

  open(no: string): void {
    this.pick(no);
    this.dcNo = ''; this.remark = '';
    this.entryDate = this.today;
    this.modalOpen = true;
  }
  close(): void { if (!this.saving) this.modalOpen = false; }
  leftItems(i: any): any[] { return (i.Items || []).filter((x: any) => x.BalanceBoxes > 0); }
  isLate(i: any): boolean { return !!i.ExpectedDispatchDate && String(i.ExpectedDispatchDate).slice(0, 10) < this.today; }

  // ---------- quantities
  setQty(r: DispatchRow, v: any): void {
    const n = Math.floor(Number(v));
    r.qty = isNaN(n) || n < 0 ? 0 : Math.min(n, r.Balance);
    this.refreshPreview();
  }
  fillAll(): void { this.rows.forEach(r => r.qty = r.Balance); this.refreshPreview(); }
  clearAll(): void { this.rows.forEach(r => r.qty = 0); this.refreshPreview(); }

  get chosen(): DispatchRow[] { return this.rows.filter(r => r.qty > 0); }
  get totalQty(): number { return this.rows.reduce((s, r) => s + (r.qty || 0), 0); }
  setPack(r: DispatchRow, v: any): void {
    r.packSizeId = v ? String(v) : '';
    r.packSizeType = this.packSizes.find(p => String(p.packsizeId) === r.packSizeId)?.packsizeType || '';
  }
  ruleFor(t: any) { return HologramService.ruleFor(this.hologramRules, t); }
  labelsPerSpoolFor(t: any): number { return Number(this.ruleFor(t).LabelsPerSpool) || DEFAULT_HOLOGRAM.LabelsPerSpool; }
  labelsPerBoxFor(t: any): number {
    const r = this.ruleFor(t);
    return (Number(r.SpoolsPerBox) || DEFAULT_HOLOGRAM.SpoolsPerBox) * (Number(r.LabelsPerSpool) || DEFAULT_HOLOGRAM.LabelsPerSpool);
  }
  get totalLabels(): number { return this.rows.reduce((s, r) => s + (r.qty || 0) * r.labelsPerBox, 0); }
  indentLabels(i: any): number {
    return (i.Items || []).reduce((s: number, x: any) => s + (Number(x.BalanceBoxes) || 0) * this.labelsPerBoxFor(x.EALTypeId), 0);
  }
  setStart(r: DispatchRow, v: any): void {
    const n = Math.floor(Number(v));
    r.startNo = isNaN(n) || n <= 0 ? null : n;
    r.startEdited = true;
    this.refreshPreview();
  }
  get placeName(): string { return this.places.find(p => String(p.Place_Id) === String(this.placeId))?.Place_Name || ''; }
  get dcOk(): boolean { return /^[A-Za-z0-9\/\-. ]{1,30}$/.test(this.dcNo.trim()); }

  get problem(): string {
    if (!this.indent || !this.totalQty) return '';
    if (!this.dcNo.trim()) return 'Enter the DC no.';
    if (!this.dcOk) return 'DC no. can have letters, numbers and / - . only.';
    if (!this.entryDate) return 'Select the dispatch date.';
    if (this.entryDate > this.today) return 'Dispatch date cannot be in the future.';
    if (!this.placeId) return 'Select place from.';
    const noPack = this.chosen.find(r => !r.packSizeId);
    if (noPack) return `Select the pack size for ${noPack.Name}.`;
    for (const r of this.chosen) {
      if (!r.startNo || r.startNo <= 0) return `Enter the first label number for ${r.Name}.`;
      const last = this.ruleFor(r.EALTypeId).LastNumberInStock;
      if (last && r.startNo <= Number(last)) return `${r.Name}: numbers up to ${Number(last).toLocaleString('en-IN')} are already in stock. Start after that.`;
    }
    // two pack sizes of the same EAL type share one number series: ranges must not overlap
    const c = this.chosen;
    for (let a = 0; a < c.length; a++)
      for (let b = a + 1; b < c.length; b++) {
        if (c[a].EALTypeId !== c[b].EALTypeId || !c[a].startNo || !c[b].startNo) continue;
        const aEnd = c[a].startNo! + c[a].qty * c[a].labelsPerBox - 1, bEnd = c[b].startNo! + c[b].qty * c[b].labelsPerBox - 1;
        if (c[a].startNo! <= bEnd && c[b].startNo! <= aEnd)
          return `${c[a].Name}: label numbers of ${c[a].packSizeType || 'one pack'} and ${c[b].packSizeType || 'another pack'} overlap. Change the first label no.`;
      }
    return '';
  }
  get canSave(): boolean { return !!this.indent && this.totalQty > 0 && !this.problem && !!this.preview && !this.saving; }

  /** Next free box no. and serial (same numbering the API uses), then numbers per row. */
  refreshPreview(): void {
    this.stock.getBoxDetails(Math.max(1, this.totalQty)).subscribe({
      next: (res: any) => {
        this.preview = { firstBox: Number(res.startBoxNo), firstSerial: Number(res.lastSpoolEnd) + 1 };
        let box = this.preview.firstBox;
        const typeNext = new Map<number, number>();
        for (const r of this.rows) {
          if (!r.qty) { r.firstBox = r.lastBox = r.firstSerial = r.lastSerial = undefined; continue; }
          r.firstBox = box; r.lastBox = box + r.qty - 1;
          // a 2nd pack size of the same type continues the series after the 1st (unless typed by hand)
          if (!r.startEdited) r.startNo = typeNext.get(r.EALTypeId) ?? (this.ruleFor(r.EALTypeId).NextStartNo ?? r.startNo);
          if (r.startNo) typeNext.set(r.EALTypeId, Math.max(typeNext.get(r.EALTypeId) || 0, r.startNo + r.qty * r.labelsPerBox));
          // each EAL type has its own number series (Hologram Master)
          const start = r.startNo || 0;
          r.firstSerial = start || undefined;
          r.lastSerial = start ? start + r.qty * r.labelsPerBox - 1 : undefined;
          box += r.qty;
        }
      },
      error: () => this.preview = null
    });
  }

  save(): void {
    if (!this.canSave || !this.preview) return;
    const data: any[] = [];
    for (const r of this.chosen) {
      for (let k = 0; k < r.qty; k++) {
        const boxNo = (r.firstBox ?? 0) + k;
        const from = (r.startNo ?? 0) + k * r.labelsPerBox;
        data.push({
          EALType: String(r.EALTypeId), selectedEalType: String(r.EALTypeId),
          BoxNo: String(boxNo), FromNo: from, FromTo: from + r.labelsPerBox - 1, StartNo: from,
          Remark: this.remark.replace(/[<>]/g, '').trim(), PackSizeId: Number(r.packSizeId), SupplierId: 0
        });
      }
    }
    const payload = {
      type: 'new', FinancialYear: this.fy, EntryDate: this.entryDate, DC_No: this.dcNo.trim(),
      FromPlace: String(this.placeId), Month: Number(this.entryDate.slice(5, 7)), IndentNo: this.indentNo, data
    };
    const summary = { dc: this.dcNo.trim(), indent: this.indentNo, boxes: data.length, firstBox: data[0].BoxNo, lastBox: data[data.length - 1].BoxNo };

    this.saving = true;
    this.stock.createStock(payload).subscribe({
      next: (res: any) => {
        this.saving = false; this.modalOpen = false;
        this.toast.show(res?.message || 'Dispatch saved.', { class: 'success' });
        this.lastSaved = summary;
        this.dcNo = ''; this.remark = '';
        this.hologram.rules(true).subscribe(r => { this.hologramRules = r || []; this.loadIndents(); });
      },
      error: (err: any) => {
        this.saving = false;
        this.toast.show(err?.error?.message || 'Could not save the dispatch.', { class: 'danger' });
        this.refreshPreview();
      }
    });
  }
}
