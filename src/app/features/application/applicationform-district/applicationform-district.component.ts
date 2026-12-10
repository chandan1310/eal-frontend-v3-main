import { Component } from '@angular/core';
import { LedgerApplyFormComponent } from '../components/ledger-apply-form.component';

/** District → Commissioner: label stock for the district's bars (authorised person, preview, 2 steps; no PO / challan). */
@Component({
  selector: 'app-applicationform-district',
  standalone: true,
  imports: [LedgerApplyFormComponent],
  template: `<app-ledger-apply-form mode="DISTRICT"></app-ledger-apply-form>`
})
export class ApplicationformDistrictComponent { }
