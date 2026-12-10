import { Component } from '@angular/core';
import { LedgerApplyFormComponent } from '../components/ledger-apply-form.component';

/** Hotel / Bar → District: apply for HOTEL/BAR labels (same flow as FL / CL: authorised person, preview, 2 steps). */
@Component({
  selector: 'app-applicationform-district-bar',
  standalone: true,
  imports: [LedgerApplyFormComponent],
  template: `<app-ledger-apply-form mode="BAR"></app-ledger-apply-form>`
})
export class ApplicationformDistrictBarComponent { }
