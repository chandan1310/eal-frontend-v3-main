import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { StockService } from '../../stock/services/stock.service';
import { ToastService } from '../../../core/services/toast.service';
import { IndentListComponent, IndentAction } from '../components/indent-list.component';
import { IndentDetailComponent } from '../components/indent-detail.component';

interface PackSize { PackSizeId: number; PackSizeType: string; NoOfBottles: number; }
/** One order line inside an EAL type: a pack size and its boxes. */
interface PackLine { packSizeId: number | null; boxQty: number; }
interface IndentRow {
  EALTypeId: number; Name: string; Type: string; Code: string;
  InStockLabels: number; OnOrderBoxes: number; MonthlyIssued: number; MonthsCover: number | null; SuggestedBoxes: number;
  PackSizes: PackSize[];
  lines: PackLine[];
}

/**
 * Create Indent – the Section login orders labels from the Nashik press.
 *   Per EAL type it shows stock, boxes already on order, monthly issue, months of cover and a suggestion,
 *   then sends the indent (period, priority, note) to Nashik Admin as "Pending". Section can cancel it while Pending.
 *   Every EAL type is ordered per bottle pack size: each allowed pack size (EALTypePackSize, SQL 018) is a tile
 *   with its own box count, so one EAL type can be ordered in several pack sizes at once.
 *   Admin / Commissioner open this page in view-only mode.
 */
@Component({
  selector: 'app-create-indent',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent, IndentListComponent, IndentDetailComponent],
  templateUrl: './create-indent.component.html',
  styleUrls: ['../../../shared/styles/indent-ui.css', './create-indent.component.css']
})
export class CreateIndentComponent implements OnInit {
  labelsPerBox = 90000;

  canCreate = false;
  accessLoaded = false;

  rows: IndentRow[] = [];
  indents: any[] = [];
  loading = false;
  saving = false;

  startDate = '';
  endDate = '';
  priority: 'Normal' | 'Urgent' = 'Normal';
  remark = '';
  today = this.iso(new Date());

  confirmOpen = false;
  cancelTarget: any = null;
  viewNo: string | null = null;

  constructor(private stockService: StockService, private toast: ToastService) { }

  ngOnInit(): void {
    this.setNextMonth();
    this.stockService.indentMyAccess().subscribe({
      next: a => {
        this.canCreate = !!a?.CanCreate;
        this.labelsPerBox = a?.LabelsPerBox || this.labelsPerBox;
        this.accessLoaded = true;
        if (this.canCreate) this.loadInfo();
      },
      error: () => { this.accessLoaded = true; }
    });
    this.loadIndents();
  }

  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Default period: next calendar month. */
  setNextMonth(): void {
    const n = new Date();
    this.startDate = this.iso(new Date(n.getFullYear(), n.getMonth() + 1, 1));
    this.endDate = this.iso(new Date(n.getFullYear(), n.getMonth() + 2, 0));
  }

  loadInfo(): void {
    this.stockService.indentCreateInfo().subscribe({
      next: (res: any) => {
        this.rows = (res?.Types || []).map((t: any) => {
          const row: IndentRow = { ...t, PackSizes: Array.isArray(t.PackSizes) ? t.PackSizes : [], lines: [] };
          row.lines = this.linesFor(row);
          return row;
        });
      },
      error: () => this.toast.show('Could not load EAL types.', { class: 'danger' })
    });
  }

  loadIndents(): void {
    this.loading = true;
    this.stockService.indentList().subscribe({
      next: (list) => { this.indents = Array.isArray(list) ? list : []; this.loading = false; },
      error: () => { this.indents = []; this.loading = false; }
    });
  }

  // ---------- pack sizes: every allowed pack size of the EAL type is one tile with its own box count
  private linesFor(row: IndentRow): PackLine[] {
    return row.PackSizes.map(p => ({ packSizeId: p.PackSizeId, boxQty: 0 }));
  }
  packName(row: IndentRow, id: number | null): string {
    return row.PackSizes.find(p => p.PackSizeId === id)?.PackSizeType || '';
  }
  /** "750ml" → "750 ml", "1000ml" → "1 L" for the tile */
  packLabel(t: string): string {
    const m = /^(\d+)\s*ml$/i.exec((t || '').trim());
    if (!m) return t;
    const n = Number(m[1]);
    return n >= 1000 && n % 1000 === 0 ? `${n / 1000} L` : `${n} ml`;
  }
  packHint(t: string): string {
    const n = Number(/^(\d+)/.exec((t || '').trim())?.[1] || 0);
    return n === 180 ? 'Pauwa' : n === 375 ? 'Adha' : n === 750 ? 'Bottle' : n === 1000 ? '1 litre' :
           n === 650 ? 'Beer bottle' : n === 500 ? 'Bottle / can' : n === 330 ? 'Pint / can' : '';
  }

  // ---------- quantities
  rowBoxes(row: IndentRow): number { return row.lines.reduce((s, l) => s + (l.boxQty || 0), 0); }
  setBoxes(row: IndentRow, line: PackLine, value: any): void {
    const n = Math.floor(Number(value));
    const others = this.rowBoxes(row) - (line.boxQty || 0);
    line.boxQty = isNaN(n) || n < 0 ? 0 : Math.min(n, Math.max(0, 10000 - others));
  }
  step(row: IndentRow, line: PackLine, by: number): void { this.setBoxes(row, line, (line.boxQty || 0) + by); }
  clearRow(row: IndentRow): void { row.lines.forEach(l => l.boxQty = 0); }
  /** Suggestion: only one pack size → put it there; several → into the first (biggest) pack, Section can move it. */
  useSuggestion(row: IndentRow): void {
    if (!row.lines.length) return;
    const rest = this.rowBoxes(row) - row.lines[0].boxQty;
    row.lines[0].boxQty = Math.max(0, row.SuggestedBoxes - rest);
  }
  useAllSuggestions(): void { this.rows.forEach(r => { if (r.SuggestedBoxes > 0 && this.rowBoxes(r) === 0) this.useSuggestion(r); }); }
  get anySuggestion(): boolean { return this.rows.some(r => r.SuggestedBoxes > 0); }

  boxesInStock(r: IndentRow): number { return Math.floor((r.InStockLabels || 0) / this.labelsPerBox * 10) / 10; }
  coverClass(r: IndentRow): string {
    if (r.MonthsCover == null) return '';
    return r.MonthsCover < 1 ? 'low' : r.MonthsCover < 2 ? 'mid' : 'ok';
  }

  get chosen(): IndentRow[] { return this.rows.filter(r => this.rowBoxes(r) > 0); }
  /** Lines that will be sent, for the review dialog. */
  get chosenLines(): { row: IndentRow; line: PackLine }[] {
    return this.rows.flatMap(row => row.lines.filter(l => l.boxQty > 0).map(line => ({ row, line })));
  }
  get totalBoxes(): number { return this.rows.reduce((s, r) => s + this.rowBoxes(r), 0); }
  get totalLabels(): number { return this.totalBoxes * this.labelsPerBox; }

  // ---------- stats
  count(...statuses: string[]): number { return this.indents.filter(i => statuses.includes(i.Status)).length; }
  get boxesOnTheWay(): number {
    return this.indents.filter(i => i.Status === 'Approved' || i.Status === 'Partially Dispatched')
      .reduce((s, i) => s + (i.BalanceBoxes || 0), 0);
  }

  // ---------- submit
  private validate(): string {
    if (!this.startDate || !this.endDate) return 'Select the period.';
    if (this.endDate < this.startDate) return 'To date cannot be before From date.';
    if (this.endDate < this.today) return 'The period has already ended.';
    if (this.totalBoxes === 0) return 'Enter boxes for at least one EAL type.';
    if (this.priority === 'Urgent' && this.remark.trim().length < 5) return 'Write why the indent is urgent.';
    return '';
  }

  review(): void {
    const err = this.validate();
    if (err) { this.toast.show(err, { class: 'warning' }); return; }
    this.confirmOpen = true;
  }

  send(): void {
    const items = this.chosenLines.map(c => ({ EALTypeId: c.row.EALTypeId, PackSizeId: c.line.packSizeId, BoxQty: c.line.boxQty }));
    this.saving = true;
    this.stockService.createIndentV2({
      StartDate: this.startDate, EndDate: this.endDate, Priority: this.priority, Remark: this.remark.trim(), Items: items
    }).subscribe({
      next: (res: any) => {
        this.saving = false;
        this.confirmOpen = false;
        this.toast.show(res?.message || 'Indent sent.', { class: 'success' });
        this.rows.forEach(r => r.lines = this.linesFor(r));
        this.remark = ''; this.priority = 'Normal';
        this.setNextMonth();
        this.loadIndents();
        this.loadInfo();
        if (res?.IndentNo) this.viewNo = res.IndentNo;
      },
      error: (err) => {
        this.saving = false;
        this.toast.show(err?.error?.message || 'Could not create the indent.', { class: 'danger' });
      }
    });
  }

  // ---------- list
  onListAction(e: { indent: any; action: IndentAction }): void {
    if (e.action === 'View') this.viewNo = e.indent.IndentNo;
    if (e.action === 'Cancel') this.cancelTarget = e.indent;
  }

  confirmCancel(): void {
    const ind = this.cancelTarget;
    if (!ind) return;
    this.stockService.indentAction(ind.IndentNo, 'Cancel').subscribe({
      next: (res: any) => { this.cancelTarget = null; this.toast.show(res?.message || 'Indent cancelled.', { class: 'success' }); this.loadIndents(); this.loadInfo(); },
      error: (err) => { this.cancelTarget = null; this.toast.show(err?.error?.message || 'Could not cancel.', { class: 'danger' }); this.loadIndents(); }
    });
  }
}
