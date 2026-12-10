import { Component, Input, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HaPatrak } from '../services/hologram-account.service';
import { HOLO_SHEET_CSS, holoSheetHtml } from '../services/hologram-sheet';

/**
 * Read-only होलोग्राम खपत पत्रक (unit and officer) – the same design for CL and FL:
 * हिसाब एक नज़र में, then the table per label and bottle category. Print / PDF use the same HTML.
 */
@Component({
  selector: 'app-hologram-account-sheet',
  standalone: true,
  imports: [CommonModule],
  encapsulation: ViewEncapsulation.None,
  styles: [HOLO_SHEET_CSS],
  template: `@if (html) { <div [innerHTML]="html"></div> }`
})
export class HologramAccountSheetComponent {
  /** All labels of the sheet (CL: Masala + Plain, FL: Spirit + Malt). */
  @Input() ps: HaPatrak[] | null = null;
  /** Older inputs (one label / CL list) – still accepted. */
  @Input() p: HaPatrak | null = null;
  @Input() cl: HaPatrak[] | null = null;

  get list(): HaPatrak[] { return this.ps?.length ? this.ps : this.cl?.length ? this.cl : this.p ? [this.p] : []; }
  get html(): string { return holoSheetHtml(this.list); }
}
