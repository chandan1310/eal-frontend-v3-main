import { ChangeDetectorRef, Component, Input, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { PurOrderService } from '../services/pur-order.service';
import { StockService } from '../../stock/services/stock.service';
import { ToastService } from '../../../core/services/toast.service';
import { ApplicationformService } from '../services/applicationform.service';
import { HologramService, HologramRule, DEFAULT_HOLOGRAM } from '../../hologram/services/hologram.service';
import { FileViewerService } from '../../../shared/services/file-viewer.service';
import { PoChallanDetailComponent } from '../../../shared/components/po-challan-detail.component';
import { ApplicationPreviewComponent, ApplicationPreviewData } from './application-preview.component';
import { environment } from '../../../../environments/environment';

/**
 * Apply for EAL – Hotel / Bar and District, built like the FL / CL forms (2 steps, authorised person, preview).
 *   BAR      : Bar → own District.   Step 1 company + authorised person · Step 2 challan + HOTEL/BAR demand.
 *   DISTRICT : District → Commissioner (label stock for the district's bars). Step 1 office + authorised person ·
 *              Step 2 demand (no purchase order, no challan).
 * Authorised persons come from "Add Auth Person" (verified + active only), exactly like FL / CL.
 */
@Component({
  selector: 'app-ledger-apply-form',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, SidebarComponent, PoChallanDetailComponent, ApplicationPreviewComponent],
  templateUrl: './ledger-apply-form.component.html',
  styleUrls: ['../applicationform-fl/applicationform-fl.component.css', './ledger-apply-form.component.css']
})
export class LedgerApplyFormComponent implements OnInit {
  @Input() mode: 'BAR' | 'DISTRICT' = 'BAR';

  private fb = inject(FormBuilder);
  private cdr = inject(ChangeDetectorRef);
  private po = inject(PurOrderService);
  private stock = inject(StockService);
  private toast = inject(ToastService);
  private appForm = inject(ApplicationformService);
  private holo = inject(HologramService);
  private router = inject(Router);
  fileViewer = inject(FileViewerService);

  get isBar(): boolean { return this.mode === 'BAR'; }
  get title(): string { return this.isBar ? 'APPLY FOR EXCISE ADHESIVE LABELS (HOTEL / BAR)' : 'DISTRICT DEMAND FOR EXCISE ADHESIVE LABELS'; }
  get step2Name(): string { return this.isBar ? '2. CHALLAN & DEMAND' : '2. DEMAND'; }
  get sendTo(): string { return this.isBar ? 'your District office' : 'the Commissioner office'; }

  step = 0;
  currentFinancialYear = '';
  districts: any[] = [];
  designations: string[] = [];
  ealTypes: any[] = [];
  hologramRules: HologramRule[] = [];
  authorisedPersons: any[] = [];
  personsLoaded = false;
  photoPath: string | null = null;
  imagePreview: string | null = null;
  challanData: any[] = [];
  challanLoader = true;
  saving = false;
  previewData: ApplicationPreviewData | null = null;
  private labelCost = 0.45;

  form: FormGroup = this.fb.group({
    s1: this.fb.group({
      companyName: [{ value: null, disabled: true }],
      address: [{ value: null, disabled: true }],
      state: [{ value: 'Chhattisgarh', disabled: true }],
      district: [{ value: null, disabled: true }],
      pin: [{ value: null, disabled: true }],
      modeOfTransport: [{ value: 'By Road', disabled: true }],
      route: [{ value: null, disabled: true }],
      authPersonName: ['', Validators.required],
      authPersonMobile: [{ value: null, disabled: true }],
      authPersonAddres: [{ value: null, disabled: true }],
      PersonName: [{ value: null, disabled: true }],
      designation: [{ value: '', disabled: true }],
      photo: [null]
    }),
    s2: this.fb.group({
      challans: this.fb.array([]),
      quantities: this.fb.array([]),
      declaration: [false, Validators.requiredTrue]
    })
  });

  get s1(): FormGroup { return this.form.get('s1') as FormGroup; }
  get s2(): FormGroup { return this.form.get('s2') as FormGroup; }
  get challanArray(): FormArray { return this.s2.get('challans') as FormArray; }
  get quantities(): FormArray<FormGroup> { return this.s2.get('quantities') as FormArray<FormGroup>; }

  ngOnInit(): void {
    const d = new Date();
    const y = d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear();
    this.currentFinancialYear = `${y}-${y + 1}`;

    this.holo.rules(true).subscribe(r => { this.hologramRules = r || []; this.quantities.controls.forEach(c => c.get('quantity')?.updateValueAndValidity()); });
    this.stock.getDistricts().subscribe({ next: r => { this.districts = r || []; this.loadCompany(); }, error: () => this.loadCompany() });
    this.appForm.getDesignations().subscribe({ next: (r: any[]) => this.designations = Array.from(new Set((r || []).map(x => x.Designation))), error: () => { } });
    this.stock.ealtypes().subscribe({
      next: (eals: any[]) => {
        // Bar: HOTEL/BAR only. District: HOTEL/BAR first, FL Spirit / Malt also allowed.
        const all = eals || [];
        const hb = all.filter(e => Number(e.Id) === 5 || String(e.Type || '').toUpperCase().includes('HOTEL'));
        const fl = all.filter(e => [1, 2].includes(Number(e.Id)));
        this.ealTypes = this.isBar ? hb : [...hb, ...fl];
        if (this.quantities.length === 0) this.addRow();
      },
      error: () => { }
    });
    this.loadPersons();
    if (this.isBar) this.loadChallans();
  }

  // ------------------------------------------------------------------ step 1
  private supplierId(): number {
    return Number(sessionStorage.getItem('SupplierId') || sessionStorage.getItem('supplierId') || 0);
  }

  private loadCompany(): void {
    const sid = this.supplierId();
    const setDistrict = (name: any) => {
      if (name == null || name === '') return;
      const m = this.districts.find(x => String(x.dist_id) === String(name) || String(x.dist_name || '').trim().toLowerCase() === String(name).trim().toLowerCase());
      this.s1.patchValue({ district: m ? m.dist_id : name });
    };
    if (sid > 0) {
      this.stock.getCompanyDetails(sid).subscribe({
        next: (r: any) => {
          this.s1.patchValue({
            companyName: r?.CompanyName, address: r?.Address, pin: r?.PinCode,
            state: r?.State === 'CG' ? 'Chhattisgarh' : (r?.State || 'Chhattisgarh'),
            modeOfTransport: r?.ModeOfTransport || 'By Road', route: r?.Route
          });
          setDistrict(r?.District);
          this.cdr.detectChanges();
        },
        error: () => this.loadProfileFallback(setDistrict)
      });
    } else {
      this.loadProfileFallback(setDistrict);
    }
  }

  /** District / bar login without a supplier profile: name, address and district from the login. */
  private loadProfileFallback(setDistrict: (n: any) => void): void {
    this.po.getSupplierDetails().subscribe({
      next: (r: any) => {
        const x = Array.isArray(r) ? r[0] : r;
        if (x) this.s1.patchValue({ companyName: x.supplier_name, address: x.supplier_address, pin: x.pin || x.PinCode || null });
        setDistrict(x?.district || x?.District || sessionStorage.getItem('District'));
        if (!this.s1.get('companyName')?.value) this.s1.patchValue({ companyName: sessionStorage.getItem('Username') || '' });
        this.cdr.detectChanges();
      },
      error: () => setDistrict(sessionStorage.getItem('District'))
    });
  }

  loadPersons(): void {
    // the API finds the owner from the login (supplier → SupplierId, Bar / District → own user)
    this.stock.getAuthPersons(this.supplierId()).subscribe({
      next: (data: any[]) => {
        this.authorisedPersons = (data || []).filter((p, i, all) => i === all.findIndex(x => x.AuthPersonId === p.AuthPersonId));
        this.personsLoaded = true;
        this.cdr.detectChanges();
      },
      error: () => { this.authorisedPersons = []; this.personsLoaded = true; }
    });
  }

  fileUrl(path: string): string {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    return `${(environment as any).fileBaseUrl || ''}${path}`;
  }

  onPerson(ev: Event): void {
    const name = (ev.target as HTMLSelectElement).value;
    const p = this.authorisedPersons.find(x => x.AuthPersonName === name);
    if (!p) return;
    this.s1.patchValue({
      authPersonMobile: p.AuthPersonMobile, authPersonAddres: p.AuthPersonAddress,
      PersonName: p.PersonName, designation: p.Designation, photo: p.PhotoPath
    });
    this.photoPath = p.PhotoPath || null;
    this.imagePreview = this.photoPath ? this.fileUrl(this.photoPath) : null;
  }

  openPhoto(): void { if (this.photoPath) this.fileViewer.openPath(this.photoPath, 'Applicant Photo'); }

  districtName(): string {
    const v = this.s1.get('district')?.value;
    return this.districts.find(d => String(d.dist_id) === String(v))?.dist_name || (v ?? '');
  }

  // ------------------------------------------------------------------ challans (bar)
  loadChallans(): void {
    this.challanLoader = true;
    this.po.getSupplierChallanDetailsFL({ financialYear: this.currentFinancialYear }).subscribe({
      next: (res: any) => {
        this.challanData = (Array.isArray(res) ? res : []).map((it: any) => {
          const total = Number(it.Amount ?? it.amount ?? 0);
          const used = Number(it.EAL_UsedAmount ?? it.UsedAmount ?? it.usedAmount ?? 0);
          return { ChallanNo: it.ChallanNo || it.challanNo, ChallanDate: it.ChallanDate || it.challanDate, Amount: total,
                   UsedAmount: used, RemainingAmount: Math.max(0, total - used), EAL_Status: it.EAL_Status || it.Status, isSelected: false };
        }).filter((c: any) => c.RemainingAmount > 0)
          .sort((a: any, b: any) => new Date(a.ChallanDate).getTime() - new Date(b.ChallanDate).getTime());
        this.challanLoader = false;
        this.cdr.detectChanges();
      },
      error: () => { this.challanData = []; this.challanLoader = false; }
    });
  }

  toggleChallan(cd: any, ev: Event): void {
    cd.isSelected = (ev.target as HTMLInputElement).checked;
    const i = this.challanArray.controls.findIndex(c => c.value.ChallanNo === cd.ChallanNo);
    if (cd.isSelected && i < 0) this.challanArray.push(this.fb.control(cd));
    if (!cd.isSelected && i >= 0) this.challanArray.removeAt(i);
    this.quantities.controls.forEach(c => c.get('quantity')?.updateValueAndValidity());
  }

  get totalChallanAmount(): number { return this.challanArray.value.reduce((s: number, c: any) => s + Number(c.RemainingAmount || 0), 0); }

  /** Labels the selected challans pay for, rounded down to whole spools (Hologram Master). */
  get permissibleLabels(): number {
    const mul = Number(this.ruleFor(5).ApplyMultiple) || DEFAULT_HOLOGRAM.ApplyMultiple;
    const n = Math.floor(this.totalChallanAmount / this.labelCost);
    return Math.floor(n / mul) * mul;
  }

  // ------------------------------------------------------------------ demand
  ruleFor(type: any) { return HologramService.ruleFor(this.hologramRules, type); }
  typeName(id: any): string {
    const e = this.ealTypes.find(x => String(x.Id) === String(id));
    return e ? `${e.Type || ''} (${e.Code || e.Name || ''})`.replace('()', '').trim() : '';
  }
  typeClass(id: any): string {
    const n = Number(id);
    return n === 5 ? 'bg-danger text-white' : n === 1 ? 'bg-primary text-white' : n === 2 ? 'bg-warning text-dark' : 'bg-secondary text-white';
  }

  addRow(): void {
    const used = new Set(this.quantities.controls.map(c => String(c.get('ealType')?.value)));
    const next = this.ealTypes.find(e => !used.has(String(e.Id)));
    if (!next) return;
    this.quantities.push(this.fb.group({
      ealType: [next.Id, Validators.required],
      quantity: [null, [Validators.required, Validators.pattern(/^\d+$/), this.qtyValidator]]
    }));
  }
  removeRow(i: number): void { if (this.quantities.length > 1) this.quantities.removeAt(i); }
  get canAddRow(): boolean { return !this.isBar && this.quantities.length < this.ealTypes.length; }
  typesFor(i: number): any[] {
    const used = new Set(this.quantities.controls.filter((_, k) => k !== i).map(c => String(c.get('ealType')?.value)));
    return this.ealTypes.filter(e => !used.has(String(e.Id)));
  }

  qtyValidator = (c: AbstractControl): { [k: string]: any } | null => {
    if (c.value === null || c.value === '' || c.value === undefined) return null;
    const type = c.parent?.get('ealType')?.value ?? 5;
    const r = this.ruleFor(type);
    const v = Number(c.value);
    const min = Number(r.MinApplyQty) || DEFAULT_HOLOGRAM.MinApplyQty;
    const mul = Number(r.ApplyMultiple) || DEFAULT_HOLOGRAM.ApplyMultiple;
    if (isNaN(v) || v < min) return { holoMin: min };
    if (mul > 1 && v % mul !== 0) return { holoMultiple: mul };
    return null;
  };

  qtyError(row: AbstractControl): string {
    const c = row.get('quantity');
    if (c?.hasError('required')) return 'Quantity is required.';
    if (c?.hasError('pattern')) return 'Enter a whole number.';
    if (c?.hasError('holoMin')) return `Minimum ${Number(c.getError('holoMin')).toLocaleString('en-IN')} labels.`;
    if (c?.hasError('holoMultiple')) return `Enter in multiples of ${Number(c.getError('holoMultiple')).toLocaleString('en-IN')} (whole spools).`;
    return '';
  }

  get totalDemand(): number { return this.quantities.controls.reduce((s, c) => s + Number(c.get('quantity')?.value || 0), 0); }

  /** Why Submit is not possible yet ('' = ready). */
  get problem(): string {
    if (!this.s1.valid) return 'Select the authorised person in step 1.';
    if (this.isBar && this.challanArray.length === 0) return 'Select at least one challan.';
    if (this.quantities.length === 0 || this.quantities.invalid) return 'Enter a valid quantity.';
    if (this.isBar && this.totalDemand > this.permissibleLabels)
      return `Demand (${this.totalDemand.toLocaleString('en-IN')}) is more than the challans allow (${this.permissibleLabels.toLocaleString('en-IN')}).`;
    if (!this.s2.get('declaration')?.value) return 'Tick the declaration.';
    return '';
  }

  // ------------------------------------------------------------------ navigation / preview / save
  next(): void {
    if (!this.s1.valid) {
      this.s1.markAllAsTouched();
      this.toast.show(this.personsLoaded && !this.authorisedPersons.length
        ? 'No verified authorised person yet. Add one from the “Authorised Person” menu – after the Excise office verifies it, it shows here.'
        : 'Select the authorised person.', { class: 'warning' });
      return;
    }
    this.step = 1;
  }
  prev(): void { this.step = 0; }

  openPreview(): void {
    if (this.problem) { this.s2.markAllAsTouched(); this.toast.show(this.problem, { class: 'warning' }); return; }
    const s1: any = this.s1.getRawValue();
    this.previewData = {
      title: this.isBar ? 'Apply for Excise Adhesive Labels (Hotel / Bar)' : 'District demand for Excise Adhesive Labels',
      company: [
        { label: this.isBar ? 'Bar / hotel name' : 'Office', value: s1.companyName },
        { label: 'Address', value: s1.address },
        { label: 'State', value: s1.state },
        { label: 'District', value: this.districtName() },
        { label: 'PIN code', value: s1.pin },
        { label: 'Mode of transport', value: s1.modeOfTransport },
        { label: 'Route', value: s1.route },
        { label: 'Sent to', value: this.isBar ? 'District office' : 'Commissioner office' }
      ],
      person: [
        { label: 'Authorised person', value: s1.authPersonName },
        { label: 'Mobile', value: s1.authPersonMobile },
        { label: 'Address', value: s1.authPersonAddres },
        { label: 'Person name', value: s1.PersonName },
        { label: 'Designation', value: s1.designation }
      ],
      photo: this.imagePreview,
      purchaseOrders: [],
      challans: (this.challanArray.value || []).map((c: any) => ({ no: c.ChallanNo, date: c.ChallanDate, amount: c.RemainingAmount })),
      demand: this.quantities.getRawValue().map((r: any) => ({ type: this.typeName(r.ealType), qty: Number(r.quantity || 0) })),
      totalDemand: this.totalDemand,
      allowed: this.isBar ? this.permissibleLabels : undefined
    };
  }

  confirmPreview(): void { this.previewData = null; this.save(); }

  save(): void {
    if (this.problem) { this.toast.show(this.problem, { class: 'warning' }); return; }
    const s1: any = this.s1.getRawValue();
    const body = {
      Company_Name: s1.companyName || '', Address: s1.address || '', District: s1.district != null ? String(s1.district) : '',
      State: s1.state || '', Pin: s1.pin ? String(s1.pin) : '', ModeOfTransport: s1.modeOfTransport || '', Route: s1.route || '',
      AuthPersonName: s1.authPersonName || '', AuthPersonPhone: s1.authPersonMobile ? String(s1.authPersonMobile) : '',
      AuthPersonAdd: s1.authPersonAddres || '', PersonName: s1.PersonName || '', Designation: s1.designation || '',
      Photo: s1.photo || '', FinancialYear: this.currentFinancialYear,
      challanDetails: this.isBar ? this.challanArray.value.map((c: any) => ({
        challanDate: c.ChallanDate, challanNo: String(c.ChallanNo || '').trim(), challanAmount: Number(c.Amount || 0), EAL_Status: c.EAL_Status || null
      })) : [],
      purchaseOrderDetails: [],
      demandDetails: this.quantities.getRawValue().map((r: any) => ({ ealtype: String(r.ealType), quantity: Number(r.quantity || 0) }))
    };
    this.saving = true;
    const call = this.isBar ? this.appForm.saveBarApplication(body) : this.appForm.saveDistrictApplication(body);
    call.subscribe({
      next: (res: any) => {
        this.saving = false;
        const b = res?.body ?? res;
        this.toast.show(`Application submitted${b?.ApplicationNo ? ' (' + b.ApplicationNo + ')' : ''}. It has been sent to ${this.sendTo}.`, { class: 'success' });
        this.router.navigate([this.isBar ? '/barapplication-history' : '/home']);
      },
      error: (err: any) => {
        this.saving = false;
        this.toast.show(err?.error?.message || err?.error?.error || (typeof err?.error === 'string' ? err.error : 'Could not submit.'), { class: 'danger' });
      }
    });
  }
}
