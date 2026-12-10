import { inject as injectHolo } from '@angular/core';
import { inject as injectFv } from '@angular/core';
import { FileViewerService } from '../../../shared/services/file-viewer.service';
import { environment } from '../../../../environments/environment';
import { HologramService, HologramRule, DEFAULT_HOLOGRAM } from '../../hologram/services/hologram.service';
import { PoChallanDetailComponent } from '../../../shared/components/po-challan-detail.component';
import { ApplicationPreviewComponent, ApplicationPreviewData } from '../components/application-preview.component';
import { HologramLetterComponent, HologramLetterState } from '../../hologram/components/hologram-letter.component';
import { HologramLetterService } from '../../hologram/services/hologram-letter.service';
import { Component, ChangeDetectorRef, OnInit } from '@angular/core';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { HoloserviceService } from '../../../core/services/holoservice.service';
import { PurOrderService } from '../services/pur-order.service';
import { NgMultiSelectDropDownModule, IDropdownSettings } from 'ng-multiselect-dropdown';
import { StockService } from '../../stock/services/stock.service';
import { ToastService } from '../../../core/services/toast.service';
import { ApplicationformService } from '../services/applicationform.service';

@Component({
  selector: 'app-applicationform-fl',
  standalone: true,
  imports: [PoChallanDetailComponent, ApplicationPreviewComponent, HologramLetterComponent, 
    SidebarComponent,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    NgMultiSelectDropDownModule,
  ],
  providers: [HoloserviceService],
  templateUrl: './applicationform-fl.component.html',
  styleUrl: './applicationform-fl.component.css'
})
export class ApplicationformflComponent implements OnInit {
  /** Hologram Master: minimum / multiple per EAL type (supplier quantity rule). */
  private hologram = injectHolo(HologramService);
  hologramRules: HologramRule[] = [];
  currentFinancialYear: string = '';
  allMonths: any[] = [];
  designations: string[] = [];
  dropdownList: any[] = [];
  dropdownSettings: IDropdownSettings = {};
  districts: any[] = [];
  applicationForm: FormGroup;
  ealTypes: any[] = [];
  challanData: any[] = [];
  imagePreview: string | ArrayBuffer | null = null;
  /** Saved path of the authorised person's photo (opens in the in-app viewer). */
  photoPath: string | null = null;
  fileViewer = injectFv(FileViewerService);

  fileUrl(path: string): string {
    if (!path) return '';
    if (/^https?:\/\//i.test(path)) return path;
    return `${(environment as any).fileBaseUrl || ''}${path}`;
  }

  openPhoto(): void {
    if (this.photoPath) this.fileViewer.openPath(this.photoPath, 'Applicant Photo');
  }
  poLoader: boolean = true;
  challanLoader: boolean = true;
  authorisedPersons: any[] = [];
  bottlingUnits: any[] = [];

  // PO & Challan Filters (including EAL Type filter for EAL-Type-based FIFO)
  poFilters = {
    search: '',
    month: '',
    year: '',
    date: '',
    ealType: ''
  };

  challanFilters = {
    search: '',
    month: '',
    year: '',
    date: ''
  };

  // PO Details Modal State
  showPoDetailModal: boolean = false;
  poDetailLoading: boolean = false;
  selectedPoDetailData: any = null;

  totalHologramLabels: number = 0;
  private labelCost: number = 0.45;
  private labelBatchSize: number = DEFAULT_HOLOGRAM.ApplyMultiple;
  totalEnteredQuantity = 0;
  currentStep2 = 0;
  steps2 = [
    '1. Company Details',
    '2. Purchase Order, Challan & Demand',
  ];

  // Usage Breakdown Metrics (PO & Challan)
  selectedPoGrossEalQuantity = 0;
  selectedPoPreviouslyUsedQuantity = 0;
  totalQuantity = 0;

  selectedChallanGrossAmount = 0;
  selectedChallanPreviouslyUsedAmount = 0;
  totalChallanAmount = 0;

  selectedEALTypes: Set<number> = new Set();

  constructor(
    private cdr: ChangeDetectorRef,
    private fb: FormBuilder,
    private POService: PurOrderService,
    private stockService: StockService,
    private toastService: ToastService,
    private router: Router,
    private applicationFormService: ApplicationformService
  ) {
    this.applicationForm = this.fb.group({
      step0Form: this.fb.group({
        purchaseOrders: this.fb.array([]),
        challans: this.fb.array([]),
        financialYear: [this.currentFinancialYear],
        approvedPOAmount: [{ value: '' }],
        approvedChallanAmount: [{ value: '' }],
      }),

      step1Form: this.fb.group({
        companyName: [null, Validators.required],
        address: [null, Validators.required],
        state: [null, Validators.required],
        district: [null, Validators.required],
        pin: [null, Validators.required],
        modeOfTransport: [null, Validators.required],
        route: [null, Validators.required],
        authPersonName: [null, Validators.required],
        authPersonMobile: [null, [Validators.required, Validators.pattern('^[0-9]{10}$')]],
        authPersonAddres: [null, Validators.required],
        PersonName: [null, Validators.required],
        designation: ['', Validators.required],
        photo: [null, Validators.required],
        photoSource: [null],
        bottlingUnitId: [''],   // taken from the selected purchase order(s) – no dropdown
      }),

      step2Form: this.fb.group({
        quantities: this.fb.array([], [this.totalQuantityValidator()]),
        checkboxControl: [false, Validators.requiredTrue]
      })
    });

    this.step1Form?.get('companyName')?.disable();
    this.step1Form?.get('address')?.disable();
    this.step1Form?.get('pin')?.disable();
    this.step1Form?.get('modeOfTransport')?.disable();
    this.step1Form?.get('route')?.disable();
    this.step1Form?.get('state')?.disable();
    this.step1Form?.get('district')?.disable();
  }

  ngOnInit(): void {
    this.hologram.rules(true).subscribe(r => {
      this.hologramRules = r || [];
      // "Permissible hologram volume" is rounded down to whole spools of this form's first EAL type
      const first = this.hologramRules.find(x => [1, 2, 3, 4].includes(Number(x.EALTypeId)));
      if (first?.ApplyMultiple) this.labelBatchSize = Number(first.ApplyMultiple);
      this.quantities?.controls?.forEach(c => c.get('quantity')?.updateValueAndValidity({ emitEvent: false }));
    });
    this.getCurrentFinancialYear();
    this.loadDesignations();
    this.loadAllMonths();
    this.loadSupplierDetails();
    this.loadDistricts();
    this.loadEalTypes();
    this.loadSupplierPurchaseOrderDetails();
    this.loadSupplierChallanDetails();
    this.loadAuthorisedPersons();
    this.loadBottlingUnits();
    this.applicationFormService.getPoShortfall('FL').subscribe({
      next: rows => { this.poShortfalls = rows || []; },
      error: () => { this.poShortfalls = []; }
    });
  }

  get availablePoEalTypes(): string[] {
    const set = new Set<string>();
    this.dropdownList.forEach(po => {
      const name = this.getEALTypeName(po);
      if (name && name !== 'N/A') set.add(name);
    });
    return Array.from(set);
  }

  get activeSelectedPoEalType(): string {
    if (this.purchaseOrderArray.length > 0) {
      return this.getEALTypeName(this.purchaseOrderArray.at(0).value);
    }
    return this.poFilters.ealType || '';
  }

  get filteredPurchaseOrders() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return this.dropdownList.filter(po => {
      const remQty = this.getPoRemainingEalQty(po);
      if (remQty <= 0) return false;

      if (po.ValidUpto) {
        const validDate = new Date(po.ValidUpto);
        validDate.setHours(0, 0, 0, 0);
        if (validDate < today) return false;
      }

      if (this.qaUnitKey && this.unitKeyOf(po) !== this.qaUnitKey) return false;   // chosen bottling unit only
      const poEalName = this.getEALTypeName(po);
      const matchesEalType = !this.poFilters.ealType || poEalName === this.poFilters.ealType;

      const poDate = po.PurchaseOrderDate ? new Date(po.PurchaseOrderDate) : null;
      const matchesSearch = !this.poFilters.search || po.PurchaseOrderNo?.toLowerCase().includes(this.poFilters.search.toLowerCase());
      const matchesDate = !this.poFilters.date || (poDate && poDate.toISOString().split('T')[0] === this.poFilters.date);
      const matchesMonth = !this.poFilters.month || (poDate && (poDate.getMonth() + 1).toString() === this.poFilters.month);
      const matchesYear = !this.poFilters.year || (poDate && poDate.getFullYear().toString() === this.poFilters.year);

      return matchesEalType && matchesSearch && matchesDate && matchesMonth && matchesYear;
    });
  }

  get filteredChallans() {
    return this.challanData.filter(cd => {
      const remAmt = this.getChallanRemainingAmount(cd);
      if (remAmt <= 0) return false;

      const cdDate = cd.ChallanDate ? new Date(cd.ChallanDate) : null;
      const matchesSearch = !this.challanFilters.search || cd.ChallanNo?.toLowerCase().includes(this.challanFilters.search.toLowerCase());
      const matchesDate = !this.challanFilters.date || (cdDate && cdDate.toISOString().split('T')[0] === this.challanFilters.date);
      const matchesMonth = !this.challanFilters.month || (cdDate && (cdDate.getMonth() + 1).toString() === this.challanFilters.month);
      const matchesYear = !this.challanFilters.year || (cdDate && cdDate.getFullYear().toString() === this.challanFilters.year);
      return matchesSearch && matchesDate && matchesMonth && matchesYear;
    });
  }

  private expandEalCodeToFullName(codeOrName: string): string {
    if (!codeOrName) return '';
    const upper = codeOrName.trim().toUpperCase();
    if (upper === 'ST') return 'SPIRIT';
    if (upper === 'ML') return 'MALT';
    if (upper === 'BR') return 'BEER';
    if (upper === 'PL') return 'PLAIN';
    if (upper === 'MS') return 'MASALA';
    if (upper === 'HB') return 'HOTEL/BAR';
    return codeOrName.trim();
  }

  getEALNameById(id: any): string {
    if (!id) return 'N/A';
    const matched = this.ealTypes.find(e => e.EALTypeId == id || e.Id == id);
    if (!matched) return 'Unknown EAL Type';
    const fullName = this.expandEalCodeToFullName(matched.Name || matched.Code);
    return matched.Type && matched.Type.toUpperCase() !== fullName.toUpperCase()
      ? `${matched.Type} - ${fullName}`
      : fullName;
  }

  getEALTypeName(po: any): string {
    if (po.EALTypeName && po.EALTypeName !== 'N/A') return po.EALTypeName;

    const ealId = po.EALTypeId || (po.Items && po.Items.length > 0 ? po.Items[0].EALTypeId : null);
    if (ealId) {
      const matchedEal = this.ealTypes.find(e => e.EALTypeId == ealId || e.Id == ealId);
      if (matchedEal) {
        const fullName = this.expandEalCodeToFullName(matchedEal.Name || matchedEal.Code);
        return matchedEal.Type && matchedEal.Type.toUpperCase() !== fullName.toUpperCase()
          ? `${matchedEal.Type} - ${fullName}`
          : fullName;
      }
    }

    if (po.Items && po.Items.length > 0 && po.Items[0].EALCode) {
      const expanded = this.expandEalCodeToFullName(po.Items[0].EALCode);
      return `FOREIGN LIQUOR - ${expanded}`;
    }

    return 'N/A';
  }

  getEALTypeBadgeStyle(ealName: string): { [key: string]: string } {
    if (!ealName || ealName.trim().toUpperCase() === 'N/A') {
      return { 'background-color': '#475569', 'color': '#ffffff' };
    }
    const upper = ealName.trim().toUpperCase();

    if (upper.includes('SPIRIT') || upper === 'ST') {
      return { 'background-color': '#0b5ed7', 'color': '#ffffff' };
    }
    if (upper.includes('MALT') || upper.includes('BEER') || upper === 'ML' || upper === 'BR') {
      return { 'background-color': '#eab308', 'color': '#111827' };
    }
    if (upper.includes('PLAIN') || upper === 'PL') {
      return { 'background-color': '#15803d', 'color': '#ffffff' };
    }
    if (upper.includes('MASALA') || upper === 'MS') {
      return { 'background-color': '#0284c7', 'color': '#ffffff' };
    }
    if (upper.includes('HOTEL') || upper === 'HB') {
      return { 'background-color': '#dc2626', 'color': '#ffffff' };
    }

    return { 'background-color': '#0b5ed7', 'color': '#ffffff' };
  }

  getEALTypeBadgeClass(ealName: string): string {
    if (!ealName) return 'bg-secondary text-white';
    const upper = ealName.trim().toUpperCase();

    if (upper.includes('SPIRIT') || upper === 'ST') return 'bg-primary text-white';
    if (upper.includes('MALT') || upper.includes('BEER') || upper === 'ML' || upper === 'BR') return 'bg-warning text-dark';
    if (upper.includes('PLAIN') || upper === 'PL') return 'bg-success text-white';
    if (upper.includes('MASALA') || upper === 'MS') return 'bg-info text-dark';
    if (upper.includes('HOTEL') || upper === 'HB') return 'bg-danger text-white';
    if (upper === 'N/A') return 'bg-secondary text-white';

    return 'bg-primary text-white';
  }

  openPoDetailsModal(po: any): void {
    this.showPoDetailModal = true;
    this.poDetailLoading = true;
    this.selectedPoDetailData = null;

    const fallbackEalType = this.getEALTypeName(po);

    const normalizeDetail = (raw: any) => {
      const totalEal = Number(raw.TotalEALQuantity ?? this.getPoTotalEalQty(po));
      const usedEal = Number(raw.UsedEALQuantity ?? this.getPoUsedEalQty(po));
      const remEal = Math.max(0, totalEal - usedEal);

      let resolvedEal = raw.EALType;
      if (!resolvedEal || resolvedEal === 'N/A') {
        resolvedEal = this.getEALNameById(raw.EALTypeId);
      }
      if (!resolvedEal || resolvedEal === 'N/A' || resolvedEal === 'Unknown EAL Type') {
        resolvedEal = fallbackEalType;
      }

      let computedStatus = 'Approved';
      if (remEal === 0) computedStatus = 'Fully Used';
      else if (usedEal > 0) computedStatus = 'Partially Used';

      return {
        ...raw,
        EALType: resolvedEal,
        TotalEALQuantity: totalEal,
        UsedEALQuantity: usedEal,
        RemainingEALQuantity: remEal,
        ComputedStatus: computedStatus
      };
    };

    if (!po.Pur_OrderId) {
      this.selectedPoDetailData = normalizeDetail(po);
      this.poDetailLoading = false;
      return;
    }

    this.POService.getPurchaseOrderDetailsById(Number(po.Pur_OrderId)).subscribe({
      next: (res) => {
        this.selectedPoDetailData = normalizeDetail(res);
        this.poDetailLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error fetching PO details:', err);
        this.selectedPoDetailData = normalizeDetail(po);
        this.poDetailLoading = false;
        this.cdr.detectChanges();
      }
    });
  }

  closePoDetailsModal(): void {
    this.showPoDetailModal = false;
    this.selectedPoDetailData = null;
  }

  // --- ALLOCATION & REMAINING HELPERS ---
  get currentAllocatedEalQuantity(): number {
    return this.totalEnteredQuantity > 0 ? this.totalEnteredQuantity : 0;
  }

  get remainingPoEalAfterCurrentAllocation(): number {
    return Math.max(0, this.totalQuantity - this.currentAllocatedEalQuantity);
  }

  get currentAllocatedChallanAmount(): number {
    const requiredAmt = Math.round(this.currentAllocatedEalQuantity * this.labelCost * 100) / 100;
    return Math.min(this.totalChallanAmount, requiredAmt);
  }

  get remainingChallanAmountAfterCurrentAllocation(): number {
    return Math.max(0, Math.round((this.totalChallanAmount - this.currentAllocatedChallanAmount) * 100) / 100);
  }

  getPoTotalEalQty(po: any): number {
    return Number(po.TotalEALQuantity ?? po.totalPOQty ?? po.TotalQty ?? 0);
  }

  getPoUsedEalQty(po: any): number {
    return Number(po.UsedEALQuantity ?? po.EAL_UsedQty ?? po.UsedQty ?? 0);
  }

  getPoRemainingEalQty(po: any): number {
    const total = this.getPoTotalEalQty(po);
    const used = this.getPoUsedEalQty(po);
    return Math.max(0, total - used);
  }

  getChallanTotalAmount(cd: any): number {
    return Number(cd.Amount ?? cd.ChallanAmount ?? 0);
  }

  getChallanUsedAmount(cd: any): number {
    return Number(cd.EAL_UsedAmount ?? cd.UsedAmount ?? 0);
  }

  getChallanRemainingAmount(cd: any): number {
    const total = this.getChallanTotalAmount(cd);
    const used = this.getChallanUsedAmount(cd);
    return Math.max(0, total - used);
  }

  // --- EAL-TYPE SCOPED FIFO PO SELECTION ---
  onEalTypeFilterChange(): void {
    if (this.poFilters.ealType && this.purchaseOrderArray.length > 0) {
      const currentSelectedType = this.getEALTypeName(this.purchaseOrderArray.at(0).value);
      if (currentSelectedType !== this.poFilters.ealType) {
        this.dropdownList.forEach(p => (p.isSelected = false));
        this.purchaseOrderArray.clear();
        this.calculateTotal();
      }
    }
  }

  onPurchaseOrderChange(po: any, event: Event) {
    const isChecked = (event.target as HTMLInputElement).checked;
    if (this.qaOk) { this.qaOk = false; this.qaMessage = 'You changed the purchase orders by hand – check the totals below.'; }
    const targetEalType = this.getEALTypeName(po);

    if (isChecked) {
      if (this.purchaseOrderArray.length > 0 && !this.sameUnit(po)) {
        po.isSelected = false;
        (event.target as HTMLInputElement).checked = false;
        this.toastService.show(
          `One application can use POs of one bottling unit only (${this.selectedUnitName || 'selected unit'}).`,
          { class: 'danger' }
        );
        return;
      }
      if (this.purchaseOrderArray.length > 0) {
        const existingEalType = this.getEALTypeName(this.purchaseOrderArray.at(0).value);
        if (existingEalType !== targetEalType) {
          po.isSelected = false;
          (event.target as HTMLInputElement).checked = false;
          this.toastService.show(
            `Cannot mix different EAL Types (${existingEalType} and ${targetEalType}) in the same allocation.`,
            { class: 'danger' }
          );
          return;
        }
      }

      // FIFO inside the same EAL type and the same bottling unit
      const sameTypeActivePos = this.dropdownList
        .filter(item => this.getEALTypeName(item) === targetEalType && this.getPoRemainingEalQty(item) > 0 && this.unitOf(item) === this.unitOf(po))
        .sort((a, b) => new Date(a.PurchaseOrderDate).getTime() - new Date(b.PurchaseOrderDate).getTime());

      const clickedIndex = sameTypeActivePos.findIndex(item => item.PurchaseOrderNo === po.PurchaseOrderNo);
      for (let i = 0; i < clickedIndex; i++) {
        if (!sameTypeActivePos[i].isSelected) {
          po.isSelected = false;
          (event.target as HTMLInputElement).checked = false;
          this.toastService.show(
            `FIFO Rule (${targetEalType}): Please select older Purchase Order (${sameTypeActivePos[i].PurchaseOrderNo}) first!`,
            { class: 'danger' }
          );
          return;
        }
      }

      if (!this.poFilters.ealType && targetEalType !== 'N/A') {
        this.poFilters.ealType = targetEalType;
      }

      this.purchaseOrderArray.push(this.fb.control(po));
    } else {
      const sameTypeActivePos = this.dropdownList
        .filter(item => this.getEALTypeName(item) === targetEalType && this.getPoRemainingEalQty(item) > 0 && this.unitOf(item) === this.unitOf(po))
        .sort((a, b) => new Date(a.PurchaseOrderDate).getTime() - new Date(b.PurchaseOrderDate).getTime());

      const clickedIndex = sameTypeActivePos.findIndex(item => item.PurchaseOrderNo === po.PurchaseOrderNo);
      for (let i = clickedIndex + 1; i < sameTypeActivePos.length; i++) {
        if (sameTypeActivePos[i].isSelected) {
          po.isSelected = true;
          (event.target as HTMLInputElement).checked = true;
          this.toastService.show(
            `FIFO Rule (${targetEalType}): Unselect newer PO (${sameTypeActivePos[i].PurchaseOrderNo}) first!`,
            { class: 'danger' }
          );
          return;
        }
      }

      const index = this.purchaseOrderArray.controls.findIndex(
        // a PO holding several EAL types is listed once per type
        (ctrl) => ctrl.value.PurchaseOrderNo === po.PurchaseOrderNo && String(ctrl.value.EALTypeId ?? '') === String(po.EALTypeId ?? '')
      );
      if (index !== -1) {
        this.purchaseOrderArray.removeAt(index);
      }

      if (this.purchaseOrderArray.length === 0) {
        this.poFilters.ealType = '';
      }
    }

    this.syncBottlingUnit();
    this.calculateTotal();
    this.rebuildDemandRows();
  }

  // ================================================================== QUICK ALLOCATION (step 2, top)
  // Supplier picks the Bottling Unit + EAL type and types the Total EAL Quantity; the oldest POs of that
  // unit/type and the oldest challans that cover it are selected automatically (FIFO). The supplier can
  // still change the ticks in the PO / Challan tables below.
  qaUnitKey = '';            // BottlingUnitId as text, 'none' for POs without a unit
  qaTypeId: number | null = null;
  qaQty: number | null = null;
  qaMessage = '';
  qaOk = false;
  /** PO / Challan tables are shown only after the first successful auto selection (unit + type + quantity). */
  qaShown = false;
  /** Open PO shortfalls (Database/027) per bottling unit + EAL type – taken first from the next PO. */
  poShortfalls: Array<{ BottlingUnitId: number | null; EALTypeId: number; Pending: number }> = [];

  pendingFor(unitKey: string, typeId: number | null): number {
    if (!unitKey || typeId === null) return 0;
    return this.poShortfalls
      .filter(r => (r.BottlingUnitId === null || r.BottlingUnitId === undefined ? 'none' : String(r.BottlingUnitId)) === unitKey
                   && Number(r.EALTypeId) === Number(typeId))
      .reduce((n, r) => n + Number(r.Pending || 0), 0);
  }

  get qaPending(): number { return this.pendingFor(this.qaUnitKey, this.qaTypeId); }

  /** Pending shortfall of the selected POs' unit + type. */
  get selectedPending(): number {
    const arr = this.applicationForm?.get('step0Form.purchaseOrders') as FormArray | null;
    const po = arr?.length ? arr.at(0).value : null;
    return po ? this.pendingFor(this.unitKeyOf(po), this.typeIdOf(po)) : 0;
  }

  /**
   * Most EAL this application may ask for.
   *  • PO balance (after an earlier shortfall) ≥ minimum → whole multiples of it, never more than the PO
   *    (15,000 in PO → 10,000, never 20,000), and never more than the challans pay for.
   *  • PO balance below the minimum and no open shortfall → exactly the minimum, if the challans pay for it;
   *    the missing part is taken from the next PO.
   */
  allowedMax(poBalance: number, pending: number, challanLabels: number, min: number, mul: number): number {
    const floorMul = (v: number) => (mul > 1 ? Math.floor(v / mul) * mul : v);
    if (pending === 0 && poBalance > 0 && poBalance < min) return challanLabels >= min ? min : 0;
    return Math.max(0, floorMul(Math.min(poBalance - pending, challanLabels)));
  }

  private unitKeyOf(po: any): string {
    const u = this.unitOf(po);
    return u === null ? 'none' : String(u);
  }

  private typeIdOf(po: any): number | null {
    const t = po?.EALTypeId ?? (po?.Items?.length ? po.Items[0].EALTypeId : null);
    return t === null || t === undefined || t === '' ? null : Number(t);
  }

  /** POs that can still be used: remaining > 0 and not expired. */
  private get usablePos(): any[] {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return this.dropdownList.filter(po => {
      if (this.getPoRemainingEalQty(po) <= 0) return false;
      if (po.ValidUpto) { const v = new Date(po.ValidUpto); v.setHours(0, 0, 0, 0); if (v < today) return false; }
      return true;
    });
  }

  /** Bottling units that have PO balance, with how many EAL are left in their POs. */
  get qaUnits(): Array<{ key: string; name: string; remaining: number }> {
    const map = new Map<string, { key: string; name: string; remaining: number }>();
    this.usablePos.forEach(po => {
      const key = this.unitKeyOf(po);
      const name = key === 'none' ? 'Bottling unit not set on PO' : (po.BottlingUnitName || `Unit ${key}`);
      const row = map.get(key) || { key, name, remaining: 0 };
      row.remaining += this.getPoRemainingEalQty(po);
      map.set(key, row);
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** EAL types available in the chosen unit's POs. */
  get qaTypes(): Array<{ id: number; name: string; remaining: number }> {
    if (!this.qaUnitKey) return [];
    const map = new Map<number, { id: number; name: string; remaining: number }>();
    this.usablePos.filter(po => this.unitKeyOf(po) === this.qaUnitKey).forEach(po => {
      const id = this.typeIdOf(po);
      if (id === null) return;
      const row = map.get(id) || { id, name: this.getEALTypeName(po), remaining: 0 };
      row.remaining += this.getPoRemainingEalQty(po);
      map.set(id, row);
    });
    return Array.from(map.values()).sort((a, b) => a.id - b.id);
  }

  private get qaPos(): any[] {
    return this.usablePos
      .filter(po => this.unitKeyOf(po) === this.qaUnitKey && this.typeIdOf(po) === this.qaTypeId)
      .sort((a, b) => new Date(a.PurchaseOrderDate).getTime() - new Date(b.PurchaseOrderDate).getTime());
  }

  private get qaChallans(): any[] {
    return this.challanData
      .filter(cd => this.getChallanRemainingAmount(cd) > 0)
      .sort((a, b) => new Date(a.ChallanDate).getTime() - new Date(b.ChallanDate).getTime());
  }

  get qaRule() { return this.ruleForType(this.qaTypeId); }
  get qaMin(): number { return Number(this.qaRule.MinApplyQty) || DEFAULT_HOLOGRAM.MinApplyQty; }
  get qaMultiple(): number { return Number(this.qaRule.ApplyMultiple) || DEFAULT_HOLOGRAM.ApplyMultiple; }

  /** Labels all challans together can pay for (whole spools). */
  get qaChallanLabels(): number {
    const amt = this.qaChallans.reduce((s, cd) => s + this.getChallanRemainingAmount(cd), 0);
    const labels = Math.floor(amt / this.labelCost);
    const mul = this.qaMultiple;
    return mul > 1 ? Math.floor(labels / mul) * mul : labels;
  }

  get qaPoRemaining(): number {
    return this.qaPos.reduce((s, po) => s + this.getPoRemainingEalQty(po), 0);
  }

  /** The most this unit / type can ask for now: PO balance and challan balance, whole spools. */
  get qaMax(): number {
    return this.allowedMax(this.qaPoRemaining, this.qaPending, this.qaChallanLabels, this.qaMin, this.qaMultiple);
  }

  /** PO balance below the minimum: the minimum can be given, the rest comes from the next PO. */
  get qaBelowMinimum(): boolean {
    return this.qaPending === 0 && this.qaPoRemaining > 0 && this.qaPoRemaining < this.qaMin;
  }

  onQaUnitChange(): void {
    const types = this.qaTypes;
    this.qaTypeId = types.length === 1 ? types[0].id : null;
    this.qaQty = null;
    this.qaMessage = '';
    this.qaOk = false;
    this.qaShown = false;
    this.clearSelection();
    this.poFilters.ealType = '';
  }

  onQaTypeChange(): void {
    this.qaTypeId = this.qaTypeId === null || (this.qaTypeId as any) === '' ? null : Number(this.qaTypeId);
    this.qaMessage = '';
    this.qaOk = false;
    this.qaShown = false;
    if (this.qaQty) this.autoAllocate(); else this.clearSelection();
  }

  /** Untick every PO and challan. */
  private clearSelection(): void {
    this.dropdownList.forEach(p => (p.isSelected = false));
    this.challanData.forEach(c => (c.isSelected = false));
    this.purchaseOrderArray.clear();
    this.challanArray.clear();
    this.syncBottlingUnit();
    this.calculateTotal();
    this.rebuildDemandRows();
  }

  /** Select the oldest POs (this unit + type) and the oldest challans that cover the quantity. */
  autoAllocate(): void {
    this.qaOk = false;
    const qty = Number(this.qaQty);
    if (!this.qaUnitKey || this.qaTypeId === null) { this.qaMessage = 'Select the Bottling Unit and the EAL type first.'; return; }
    if (!qty || qty <= 0) { this.qaMessage = ''; this.qaShown = false; this.clearSelection(); return; }
    const min = this.qaMin, mul = this.qaMultiple;
    if (qty < min) { this.qaMessage = `Minimum ${min.toLocaleString('en-IN')} EAL.`; return; }
    if (mul > 1 && qty % mul !== 0) { this.qaMessage = `Enter the quantity in multiples of ${mul.toLocaleString('en-IN')}.`; return; }
    const fmt = (n: number) => n.toLocaleString('en-IN');
    if (qty > this.qaChallanLabels) {
      this.qaMessage = `Your challans pay for only ${fmt(this.qaChallanLabels)} EAL. Deposit a new challan or enter less.`; return;
    }
    if (qty > this.qaMax) {
      this.qaMessage = this.qaBelowMinimum
        ? `Your PO balance is ${fmt(this.qaPoRemaining)}. You can apply for exactly ${fmt(this.qaMin)} EAL – ${fmt(this.qaMin - this.qaPoRemaining)} will be adjusted from your next purchase order.`
        : this.qaPending > 0
          ? `${fmt(this.qaPending)} EAL of an earlier application are still to be adjusted from your purchase orders. You can apply for up to ${fmt(this.qaMax)} EAL.`
          : `Your purchase orders of this bottling unit allow up to ${fmt(this.qaMax)} EAL.`;
      return;
    }

    this.clearSelection();
    // POs – oldest first until the quantity (+ an earlier shortfall) is covered
    let need = qty + this.qaPending;
    for (const po of this.qaPos) {
      if (need <= 0) break;
      po.isSelected = true;
      this.purchaseOrderArray.push(this.fb.control(po));
      need -= this.getPoRemainingEalQty(po);
    }
    // challans – oldest first until the label cost is covered
    let needAmt = Math.round(qty * this.labelCost * 100) / 100;
    for (const cd of this.qaChallans) {
      if (needAmt <= 0) break;
      cd.isSelected = true;
      this.challanArray.push(this.fb.control(cd));
      needAmt = Math.round((needAmt - this.getChallanRemainingAmount(cd)) * 100) / 100;
    }

    this.poFilters.ealType = this.getEALTypeName(this.purchaseOrderArray.at(0)?.value) || '';
    this.syncBottlingUnit();
    this.calculateTotal();
    this.rebuildDemandRows();
    // the demand row of this EAL type gets the quantity
    const row = this.quantities.controls.find(c => Number(c.get('ealType')?.value) === Number(this.qaTypeId));
    row?.get('quantity')?.setValue(qty);
    row?.get('quantity')?.markAsTouched();
    this.calculateTotal();
    this.qaOk = true;
    this.qaShown = true;
    this.qaMessage = `${this.purchaseOrderArray.length} purchase order(s) and ${this.challanArray.length} challan(s) selected automatically. You can change them below.`;
    if (this.qaShortNow > 0)
      this.qaMessage += ` PO is short by ${this.qaShortNow.toLocaleString('en-IN')} – it will be adjusted from your next purchase order.`;
  }

  // ------------------------------------------------------------------ summary under "Bottling Unit & Total EAL Quantity"
  get qaLabelCost(): number { return this.labelCost; }
  get qaCost(): number { return Math.round(this.totalEnteredQuantity * this.labelCost * 100) / 100; }

  /** How much of each selected PO this application uses (oldest first). */
  get qaPoBreakdown(): Array<{ no: string; type: string; balance: number; take: number; left: number }> {
    let need = this.totalEnteredQuantity + this.selectedPending;
    return [...(this.purchaseOrderArray.value || [])]
      .sort((a: any, b: any) => new Date(a.PurchaseOrderDate).getTime() - new Date(b.PurchaseOrderDate).getTime())
      .map((po: any) => {
        const balance = this.getPoRemainingEalQty(po);
        const take = Math.max(0, Math.min(balance, need));
        need -= take;
        return { no: po.PurchaseOrderNo, type: String(po.EALTypeId ?? ''), balance, take, left: balance - take };
      });
  }

  /** How much of each selected challan this application uses (oldest first). */
  get qaChallanBreakdown(): Array<{ no: string; balance: number; take: number; left: number }> {
    let need = this.qaCost;
    return [...(this.challanArray.value || [])]
      .sort((a: any, b: any) => new Date(a.ChallanDate).getTime() - new Date(b.ChallanDate).getTime())
      .map((cd: any) => {
        const balance = this.getChallanRemainingAmount(cd);
        const take = Math.round(Math.max(0, Math.min(balance, need)) * 100) / 100;
        need = Math.round((need - take) * 100) / 100;
        return { no: cd.ChallanNo, balance, take, left: Math.round((balance - take) * 100) / 100 };
      });
  }

  /** Selected POs / challans do not allow the quantity (after manual changes). */
  get qaShortfall(): boolean {
    const qty = this.totalEnteredQuantity;
    return qty > 0 && (qty > this.maxApplicableQuantity || this.totalChallanAmount + 0.001 < this.qaCost);
  }

  /** Labels of this application without PO cover (taken from the next PO). */
  get qaShortNow(): number {
    return Math.max(0, this.totalEnteredQuantity + this.selectedPending - this.totalQuantity);
  }

  // ------------------------------------------------------------------ bottling unit from the PO
  /** Bottling unit id of a PO row (null when the PO has none yet). */
  unitOf(po: any): number | null {
    const v = po?.BottlingUnitId;
    return v === null || v === undefined || v === '' ? null : Number(v);
  }

  get selectedUnitId(): number | null {
    return this.purchaseOrderArray.length ? this.unitOf(this.purchaseOrderArray.at(0).value) : null;
  }

  get selectedUnitName(): string {
    const po = this.purchaseOrderArray.length ? this.purchaseOrderArray.at(0).value : null;
    if (!po) return '';
    return po.BottlingUnitName || (this.unitOf(po) === null ? 'Not set on PO' : `Unit ${this.unitOf(po)}`);
  }

  /** A PO can join the selection only when it belongs to the same bottling unit. */
  sameUnit(po: any): boolean {
    return this.purchaseOrderArray.length === 0 || this.unitOf(po) === this.selectedUnitId;
  }

  /** Grey out POs of another bottling unit once one PO is selected. */
  isPoBlocked(po: any): boolean {
    return !po?.isSelected && this.purchaseOrderArray.length > 0 && !this.sameUnit(po);
  }

  private syncBottlingUnit(): void {
    this.step1Form?.patchValue({ bottlingUnitId: this.selectedUnitId ?? '' }, { emitEvent: false });
  }

  /** Demand rows follow the selected POs' EAL type (same page now); entered quantities are kept. */
  rebuildDemandRows(): void {
    const oldQty = new Map<number, any>();
    (this.quantities.getRawValue() || []).forEach((r: any) => oldQty.set(Number(r.ealType), r.quantity));

    const types = new Set<number>();
    (this.purchaseOrderArray.value || []).forEach((po: any) => {
      if (po.EALTypeId) types.add(Number(po.EALTypeId));
      else (po.Items || []).forEach((it: any) => it.EALTypeId && types.add(Number(it.EALTypeId)));
    });
    const now = Array.from(types).sort();
    const before = Array.from(oldQty.keys()).sort();
    if (now.join(',') === before.join(',')) { this.calculateTotal(); return; }

    this.quantities.clear();
    this.selectedEALTypes.clear();
    now.forEach(t => {
      this.addDemandRow(t);
      const q = oldQty.get(t);
      if (q !== undefined && q !== null && q !== '') this.quantities.at(this.quantities.length - 1).get('quantity')?.setValue(q);
    });
    this.calculateTotal();
  }

  onChallanChange(challan: any, event: Event) {
    const isChecked = (event.target as HTMLInputElement).checked;
    if (this.qaOk) { this.qaOk = false; this.qaMessage = 'You changed the challans by hand – check the totals below.'; }

    if (isChecked) {
      if (this.getChallanRemainingAmount(challan) <= 0) {
        challan.isSelected = false;
        (event.target as HTMLInputElement).checked = false;
        this.toastService.show('Selected Challan has zero remaining balance.', { class: 'danger' });
        return;
      }
      this.challanArray.push(this.fb.control(challan));
    } else {
      const index = this.challanArray.controls.findIndex(
        (ctrl) => ctrl.value.ChallanNo === challan.ChallanNo
      );
      if (index !== -1) {
        this.challanArray.removeAt(index);
      }
    }

    this.calculateTotal();
  }

  calculateTotal() {
    this.selectedPoGrossEalQuantity = this.purchaseOrderArray.value.reduce(
      (sum, po) => sum + this.getPoTotalEalQty(po), 0
    );
    this.selectedPoPreviouslyUsedQuantity = this.purchaseOrderArray.value.reduce(
      (sum, po) => sum + this.getPoUsedEalQty(po), 0
    );
    this.totalQuantity = this.purchaseOrderArray.value.reduce(
      (sum, po) => sum + this.getPoRemainingEalQty(po), 0
    );

    this.selectedChallanGrossAmount = this.challanArray.value.reduce(
      (sum, cd) => sum + this.getChallanTotalAmount(cd), 0
    );
    this.selectedChallanPreviouslyUsedAmount = this.challanArray.value.reduce(
      (sum, cd) => sum + this.getChallanUsedAmount(cd), 0
    );
    this.totalChallanAmount = this.challanArray.value.reduce(
      (sum, cd) => sum + this.getChallanRemainingAmount(cd), 0
    );

    this.totalEnteredQuantity = this.quantities.controls.reduce((sum: number, control: AbstractControl) => {
      const qty = control.get('quantity')?.value;
      return sum + (qty ? +qty : 0);
    }, 0);

    const initialLabels = Math.floor(this.totalChallanAmount / this.labelCost);
    this.totalHologramLabels = Math.floor(initialLabels / this.labelBatchSize) * this.labelBatchSize;

    this.quantities.updateValueAndValidity();
  }

  // --- DATA LOADERS ---
  loadBottlingUnits(): void {
    this.stockService.getBottlingUnits().subscribe({
      next: (data: any[]) => { this.bottlingUnits = data; },
      error: (err) => console.error('Error fetching bottling units:', err)
    });
  }

  loadAuthorisedPersons(): void {
    const sessionSupplierId = sessionStorage.getItem('SupplierId') || sessionStorage.getItem('supplierId');
    const supplierId = Number(sessionSupplierId);
    if (!supplierId) return;

    this.stockService.getAuthPersons(supplierId).subscribe({
      next: (data: any[]) => {
        // one entry per person, even if the API returns repeats
        this.authorisedPersons = (data || []).filter((p, i, all) =>
          i === all.findIndex(x => x.AuthPersonId === p.AuthPersonId));
      },
      error: (err) => console.error('Error fetching authorised persons:', err)
    });
  }

  onAuthPersonSelect(event: any): void {
    const selectedName = event.target.value;
    const selectedPerson = this.authorisedPersons.find(p => p.AuthPersonName === selectedName);

    if (selectedPerson) {
      this.step1Form?.patchValue({
        authPersonMobile: selectedPerson.AuthPersonMobile,
        authPersonAddres: selectedPerson.AuthPersonAddress,
        PersonName: selectedPerson.PersonName,
        designation: selectedPerson.Designation,
        photo: selectedPerson.PhotoPath
      });

      this.photoPath = selectedPerson.PhotoPath || null;
      this.imagePreview = this.photoPath ? this.fileUrl(this.photoPath) : null;
    }
  }

  loadDesignations() {
    this.applicationFormService.getDesignations().subscribe({
      next: (data: any[]) => {
        this.designations = Array.from(new Set(data.map(item => item.Designation)));
      },
      error: (err) => console.error('Error fetching designations', err)
    });
  }

  get step1Form(): FormGroup | null { return this.applicationForm.get('step1Form') as FormGroup | null; }
  get step2Form(): FormGroup | null { return this.applicationForm.get('step2Form') as FormGroup | null; }
  get step0Form(): FormGroup | null { return this.applicationForm.get('step0Form') as FormGroup | null; }
  get purchaseOrderArray(): FormArray { return this.applicationForm.get('step0Form.purchaseOrders') as FormArray; }
  get challanArray(): FormArray { return this.applicationForm.get('step0Form.challans') as FormArray; }
  get quantities(): FormArray<FormGroup> { return this.applicationForm.get('step2Form.quantities') as FormArray<FormGroup>; }

  loadAllMonths(): void {
    this.stockService.getAllMonths().subscribe({
      next: (months) => { this.allMonths = months; },
      error: (error) => console.error('Error fetching months:', error)
    });
  }

  loadDistricts(): void {
    this.stockService.getDistricts().subscribe({
      next: (response) => { this.districts = response; },
      error: (error) => console.error('Error fetching districts:', error)
    });
  }

  getStep1DistrictName(): string {
    const distId = this.step1Form?.get('district')?.value;
    if (!distId) return '';
    const matched = this.districts.find(d => d.dist_id == distId);
    return matched ? matched.dist_name : '';
  }

  loadSupplierDetails(): void {
    const sessionSupplierId = sessionStorage.getItem('SupplierId') || sessionStorage.getItem('supplierId');
    const supplierId = Number(sessionSupplierId);
    if (!supplierId) return;

    this.poLoader = true;
    this.stockService.getCompanyDetails(supplierId).subscribe({
      next: (response: any) => {
        if (this.step1Form) {
          this.step1Form.patchValue({
            companyName: response.CompanyName,
            address: response.Address,
            state: response.State === 'CG' ? 'Chhattisgarh' : response.State,
            pin: response.PinCode,
            modeOfTransport: response.ModeOfTransport,
            route: response.Route
          });

          if (response.District) {
            const matchedDistrict = this.districts.find(
              d => d.dist_name.trim().toLowerCase() === response.District.trim().toLowerCase()
            );
            if (matchedDistrict) {
              this.step1Form.patchValue({ district: matchedDistrict.dist_id });
            }
          }
          this.cdr.detectChanges();
        }
        this.poLoader = false;
      },
      error: (error) => {
        console.error('Error loading details:', error);
        this.poLoader = false;
      }
    });
  }

  loadSupplierPurchaseOrderDetails(): void {
    this.poLoader = true;
    const sessionSupplierId = sessionStorage.getItem('SupplierId') || sessionStorage.getItem('supplierId');
    const supplierId = Number(sessionSupplierId);

    if (!supplierId) {
      this.poLoader = false;
      return;
    }

    this.POService.getPurchaseOrdersBySupplierId(supplierId).subscribe({
      next: (response: any[]) => {
        if (response && response.length > 0) {
          this.dropdownList = response.map((item) => {
            const totalEal = item.TotalEALQuantity ?? item.TotalQty ?? item.totalQty ?? item.Amount ?? item.POAmount ?? 0;
            const usedEal = item.UsedEALQuantity ?? item.UsedQty ?? item.usedQty ?? item.UsedAmount ?? 0;
            return {
              ...item,
              PurchaseOrderNo: item.PurchaseOrderNo || item.purchaseOrderNo || item.poNo,
              PurchaseOrderDate: item.PurchaseOrderDate || item.podate || item.PODate,
              TotalEALQuantity: totalEal,
              UsedEALQuantity: usedEal,
              RemainingEALQuantity: Math.max(0, totalEal - usedEal),
              totalPOQty: totalEal,
              EAL_UsedQty: usedEal,
              isSelected: false
            };
          });

          this.dropdownList.sort((a, b) => new Date(a.PurchaseOrderDate).getTime() - new Date(b.PurchaseOrderDate).getTime());
        } else {
          this.dropdownList = [];
        }
        this.poLoader = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error loading PO orders:', err);
        this.dropdownList = [];
        this.poLoader = false;
        this.cdr.detectChanges();
      }
    });
  }

  loadSupplierChallanDetails(): void {
    this.challanLoader = true;
    this.POService.getSupplierChallanDetailsFL({ financialYear: this.currentFinancialYear || '2026-2027' }).subscribe({
      next: (response: any) => {
        if (Array.isArray(response)) {
          this.challanData = response.map(item => {
            const totalAmt = Number(item.Amount ?? item.amount ?? 0);
            const usedAmt = Number(item.EAL_UsedAmount ?? item.UsedAmount ?? item.usedAmount ?? 0);
            return {
              ChallanNo: item.ChallanNo || item.challanNo,
              ChallanDate: item.ChallanDate || item.challanDate,
              Amount: totalAmt,
              UsedAmount: usedAmt,
              RemainingAmount: Math.max(0, totalAmt - usedAmt),
              EAL_Status: item.EAL_Status || item.Status,
              EAL_UsedAmount: usedAmt,
              isSelected: false
            };
          });

          this.challanData.sort((a, b) => new Date(a.ChallanDate).getTime() - new Date(b.ChallanDate).getTime());
        } else {
          this.challanData = [];
        }
        this.cdr.detectChanges();
        this.challanLoader = false;
      },
      error: (error) => {
        console.error('Error fetching challans:', error);
        this.challanData = [];
        this.challanLoader = false;
      },
    });
  }

  loadEalTypes(): void {
    this.stockService.ealtypes().subscribe({
      next: (eals) => {
        if (eals.length > 0) {
          this.ealTypes = eals.filter(item => item['Type'] == 'FOREIGN LIQUOR' || item['Type'] == 'FL');
        }
      },
      error: (error) => console.error('Error fetching types:', error)
    });
  }

  onEalTypeChange(index: number) {
    this.selectedEALTypes.clear();
    this.quantities.controls.forEach((group) => {
      const selectedValue = group.get('ealType')?.value;
      if (selectedValue !== null) {
        this.selectedEALTypes.add(Number(selectedValue));
      }
    });

    this.totalEnteredQuantity = this.quantities.controls.reduce((sum: number, control: AbstractControl) => {
      const qty = control.get('quantity')?.value;
      return sum + (qty ? +qty : 0);
    }, 0);

    this.quantities.updateValueAndValidity({ emitEvent: false });
  }

  // ------------------------------------------------------------------ preview before submit
  previewData: ApplicationPreviewData | null = null;

  /** Submit button: show everything read-only first; "Confirm & Submit" saves. */
  openPreview(): void {
    if (!this.step2Form?.valid) { this.step2Form?.markAllAsTouched(); return; }
    const s1: any = this.step1Form?.getRawValue() || {};
    const district = this.districts.find((d: any) => String(d.dist_id) === String(s1.district));
    const unit = { UnitName: this.selectedUnitName || this.bottlingUnits.find((u: any) => String(u.UnitID) === String(s1.bottlingUnitId))?.UnitName };
    const rows: any[] = this.quantities.getRawValue() || [];
    const total = rows.reduce((sum, r) => sum + Number(r.quantity || 0), 0);
    this.previewData = {
      title: 'Apply for Excise Adhesive Labels (FL)',
      company: [
        { label: 'Company name', value: s1.companyName },
        { label: 'Office / factory address', value: s1.address },
        { label: 'State', value: s1.state },
        { label: 'District', value: district?.dist_name || s1.district },
        { label: 'PIN code', value: s1.pin },
        { label: 'Mode of transport', value: s1.modeOfTransport },
        { label: 'Route', value: s1.route }
      ],
      person: [
        { label: 'Authorised person', value: s1.authPersonName },
        { label: 'Mobile', value: s1.authPersonMobile },
        { label: 'Address', value: s1.authPersonAddres },
        { label: 'Person name', value: s1.PersonName },
        { label: 'Designation', value: s1.designation },
        { label: 'Bottling unit (from PO)', value: unit?.UnitName || s1.bottlingUnitId }
      ],
      photo: (this as any).imagePreview || null,
      purchaseOrders: (this.purchaseOrderArray.value || []).map((po: any) => ({
        no: po.PurchaseOrderNo, date: po.PurchaseOrderDate,
        type: this.getEALTypeName(po) + (po.BottlingUnitName ? ' · ' + po.BottlingUnitName : ''), qty: this.getPoRemainingEalQty(po)
      })),
      challans: (this.challanArray.value || []).map((cd: any) => ({
        no: cd.ChallanNo, date: cd.ChallanDate, amount: this.getChallanRemainingAmount(cd)
      })),
      demand: rows.map(r => ({ type: this.getEALNameById(r.ealType), qty: Number(r.quantity || 0) })),
      totalDemand: total,
      allowed: Math.min(this.totalQuantity, this.totalHologramLabels) || undefined
    };
  }

  confirmPreview(): void {
    this.previewData = null;
    this.saveApplication();
  }

  // ---- Hologram Pradaay letter (Database/055): in-state plant → DSC-signed letter required
  private letterSvc = injectHolo(HologramLetterService);
  hologramLetter: HologramLetterState = { required: false, token: null };
  get letterBlocking(): boolean { return this.hologramLetter.required && !this.hologramLetter.token; }
  get letterPoIds(): string {
    return (this.purchaseOrderArray.value || []).map((p: any) => Number(p?.Pur_OrderId) || 0).filter((x: number) => x > 0).sort((a: number, b: number) => a - b).join(',');
  }
  /** "no|dd/MM/yyyy" per selected challan, joined with ";" (a string, so the letter only reacts to real changes). */
  get letterChallans(): string {
    const d = (v: any) => { const x = new Date(v); return isNaN(x.getTime()) ? '' : `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`; };
    return (this.challanArray.value || []).map((c: any) => `${String(c?.ChallanNo || '').trim()}|${d(c?.ChallanDate)}`).join(';');
  }
  get letterCompany(): string { return this.applicationForm.get('step1Form.companyName')?.value || ''; }
  get letterAddress(): string { return this.applicationForm.get('step1Form.address')?.value || ''; }

  saveApplication() {
    if (this.letterBlocking) {
      this.toastService.show('This application is for an in-state plant – download the hologram letter, sign it with DSC and upload it.', { class: 'warning' });
      return;
    }
    const quantitiesValue = this.applicationForm.get('step2Form.quantities')?.getRawValue();
    const step1 = this.applicationForm.get('step1Form');

    const totalAppliedDemand = (quantitiesValue || []).reduce(
      (sum: number, curr: any) => sum + Number(curr.quantity || 0), 0
    );

    // Same limit as the form: a PO below the minimum may still give the minimum (rest adjusted from the next PO)
    const maxAllowed = this.maxApplicableQuantity;
    if (totalAppliedDemand > maxAllowed) {
      this.toastService.show(
        `Applied EAL quantity (${totalAppliedDemand}) exceeds the quantity you can apply for (${maxAllowed}).`,
        { class: 'danger' }
      );
      return;
    }

    if (totalAppliedDemand > this.totalHologramLabels) {
      this.toastService.show(
        `Applied EAL quantity (${totalAppliedDemand}) exceeds permissible hologram volume (${this.totalHologramLabels}).`,
        { class: 'danger' }
      );
      return;
    }

    let remainingDemand = totalAppliedDemand;
    const orderedSelectedPos = [...this.purchaseOrderArray.value].sort(
      (a, b) => new Date(a.PurchaseOrderDate).getTime() - new Date(b.PurchaseOrderDate).getTime()
    );

    const applicationData = {
      Company_Name: step1?.get('companyName')?.value || '',
      Address: step1?.get('address')?.value || '',
      District: step1?.get('district')?.value != null ? String(step1.get('district')?.value) : '',
      State: step1?.get('state')?.value || '',
      Pin: step1?.get('pin')?.value ? String(step1.get('pin')?.value) : '',
      ModeOfTransport: step1?.get('modeOfTransport')?.value || '',
      Route: step1?.get('route')?.value || '',
      AuthPersonName: step1?.get('authPersonName')?.value || '',
      AuthPersonPhone: step1?.get('authPersonMobile')?.value ? String(step1.get('authPersonMobile')?.value) : '',
      AuthPersonAdd: step1?.get('authPersonAddres')?.value || '',
      PersonName: step1?.get('PersonName')?.value || '',
      Designation: step1?.get('designation')?.value || '',
      Photo: step1?.get('photo')?.value || '',
      BottlingUnitId: step1?.get('bottlingUnitId')?.value ? Number(step1?.get('bottlingUnitId')?.value) : null,
      FinancialYear: this.applicationForm.get('step0Form.financialYear')?.value || this.currentFinancialYear,

      challanDetails: this.challanArray.value.map((challan: any) => ({
        challanDate: challan.ChallanDate,
        challanNo: String(challan.ChallanNo || '').trim(),
        challanAmount: Number(challan.Amount ?? challan.ChallanAmount ?? 0),
        EAL_Status: challan.EAL_Status || null
      })),

      purchaseOrderDetails: orderedSelectedPos.map((po: any) => {
        const poAvailable = this.getPoRemainingEalQty(po);
        const poUsedNow = remainingDemand > 0 ? Math.min(poAvailable, remainingDemand) : 0;
        remainingDemand = Math.max(0, remainingDemand - poUsedNow);
        return {
          PurchaseOrderNo: String(po.PurchaseOrderNo || '').trim(),
          PODate: po.PurchaseOrderDate,
          POAmount: Number(po.Amount || po.POAmount || 0),
          UsedAmount: Number(po.UsedAmount || 0),
          totalPOQty: this.getPoTotalEalQty(po),
          used_qty: poUsedNow,
          EAL_Status: po.EAL_Status || null,
          Pur_OrderId: po.Pur_OrderId ? Number(po.Pur_OrderId) : null
        };
      }),

      demandDetails: (quantitiesValue || []).map((demand: any) => ({
        ealtype: String(demand.ealType || '1'),
        quantity: Number(demand.quantity || 0),
      }))
    };

    this.applicationFormService.saveApplication(applicationData).subscribe({
      next: (res: any) => {
        const appNoMsg = res?.ApplicationNo ? ` (${res.ApplicationNo})` : '';
        this.toastService.show(`Application submitted successfully${appNoMsg}!`, { class: 'success' });
        // the DSC-signed hologram letter goes with the new application
        const letter = this.hologramLetter;
        if (letter.required && letter.token && res?.AppId) {
          this.letterSvc.attach(Number(res.AppId), letter.token, letter.fileName || undefined).subscribe({
            error: (e: any) => this.toastService.show(e?.error?.message || 'Application saved, but the hologram letter could not be attached.', { class: 'danger' })
          });
        }
        this.hologramLetter = { required: false, token: null };
        this.resetForm();
        this.loadSupplierPurchaseOrderDetails();
        this.loadSupplierChallanDetails();
        this.router.navigate(['/applicationHistory']);
      },
      error: (err) => {
        console.error('Submission failed full error:', err);
        console.error('Backend SQL/Validation message:', err?.error);
        const exactError =
          err?.error?.error ||
          err?.error?.message ||
          (typeof err?.error === 'string' ? err.error : 'Database transaction failed.');
        this.toastService.show(exactError, { class: 'danger' });
      }
    });
  }

  getCurrentFinancialYear(): void {
    const currentDate = new Date();
    let year = currentDate.getFullYear();
    if (currentDate.getMonth() < 3) year--;
    this.currentFinancialYear = `${year}-${year + 1}`;
    this.applicationForm.get('step0Form')?.patchValue({ financialYear: this.currentFinancialYear });
  }

  addDemandRow(ealId: any = null) {
    const newRow = this.fb.group({
      ealType: [{ value: ealId, disabled: ealId !== null }, Validators.required],
      quantity: [null, [
        Validators.required,
        this.hologramQtyValidator
      ]]
    });
    this.quantities.push(newRow);

    const index = this.quantities.length - 1;
    this.quantities.at(index).get('ealType')?.valueChanges.subscribe(() => this.onEalTypeChange(index));
    this.quantities.at(index).get('quantity')?.valueChanges.subscribe(() => this.onEalTypeChange(index));
  }

  nextStep2() {
    if (this.currentStep2 === 0 && !this.step1Form?.valid) {
      this.step1Form?.markAllAsTouched();
      return;
    }

    if (this.currentStep2 < this.steps2.length - 1) this.currentStep2++;
    this.syncBottlingUnit();
    if (this.purchaseOrderArray.length === 0) { this.quantities.clear(); this.selectedEALTypes.clear(); return; }

    this.quantities.clear();
    this.selectedEALTypes.clear();

    const selectedPOs = this.purchaseOrderArray.value;
    const uniqueEALTypeIds = new Set<number>();

    selectedPOs.forEach((po: any) => {
      if (po.EALTypeId) {
        uniqueEALTypeIds.add(Number(po.EALTypeId));
      } else if (po.Items && po.Items.length > 0) {
        po.Items.forEach((item: any) => {
          if (item.EALTypeId) {
            uniqueEALTypeIds.add(Number(item.EALTypeId));
          }
        });
      }
    });

    if (uniqueEALTypeIds.size > 0) {
      uniqueEALTypeIds.forEach(typeId => {
        const matchedEal = this.ealTypes.find(e => Number(e.EALTypeId || e.Id) === typeId);
        this.addDemandRow(matchedEal ? Number(matchedEal.EALTypeId || matchedEal.Id) : typeId);
      });
    } else {
      this.addDemandRow(1);
    }

    this.calculateTotal();
  }

  /** Minimum and "multiple of" for the row's EAL type, from Hologram Master. */
  ruleForType(ealType: any) { return HologramService.ruleFor(this.hologramRules, ealType); }

  /** Row's EAL type sits next to quantity in the same form group. */
  hologramQtyValidator = (control: AbstractControl): { [key: string]: any } | null => {
    const value = Number(control.value);
    if (control.value === null || control.value === undefined || control.value === '') return null;
    const type = control.parent?.get('ealType')?.value;
    const r = this.ruleForType(type);
    const min = Number(r.MinApplyQty) || DEFAULT_HOLOGRAM.MinApplyQty;
    const mul = Number(r.ApplyMultiple) || DEFAULT_HOLOGRAM.ApplyMultiple;
    if (isNaN(value) || value < min) return { holoMin: { min } };
    if (mul > 1 && value % mul !== 0) return { holoMultiple: { mul } };
    return null;
  };

  /** Text under the quantity box. */
  qtyRuleText(row: AbstractControl): string {
    const r = this.ruleForType(row.get('ealType')?.value);
    const min = Number(r.MinApplyQty) || DEFAULT_HOLOGRAM.MinApplyQty;
    const mul = Number(r.ApplyMultiple) || DEFAULT_HOLOGRAM.ApplyMultiple;
    return mul > 1 && mul !== 1
      ? `Please enter a valid EAL quantity (minimum ${min.toLocaleString('en-IN')}, in multiples of ${mul.toLocaleString('en-IN')}).`
      : `Please enter a valid EAL quantity (minimum ${min.toLocaleString('en-IN')}).`;
  }

  multipleOf100Validator(control: AbstractControl): { [key: string]: boolean } | null {
    const value = control.value;
    if (value !== null && value !== undefined && value % 100 !== 0) {
      return { 'invalidMultiple': true };
    }
    return null;
  }

  prevStep() {
    if (this.currentStep2 > 0) this.currentStep2--;
  }

  /**
   * PO and challan both selected and both have balance. The challan may be worth more than the PO needs:
   * the application can ask for up to min(PO remaining, labels the challan pays for) and only that much
   * challan amount is used (the rest stays on the challan for the next application).
   */
  isStep0Valid(): boolean {
    return this.purchaseOrderArray.length > 0 &&
      this.challanArray.length > 0 &&
      this.totalQuantity > 0 &&
      this.totalHologramLabels > 0 &&
      this.maxApplicableQuantity >= this.minApplyQty;
  }

  /** Rule of the selected POs' EAL type (Hologram Master): minimum and "multiple of". */
  get selectedRule() {
    const type = this.purchaseOrderArray?.value?.[0]?.EALTypeId;
    return this.ruleForType(type);
  }
  get minApplyQty(): number { return Number(this.selectedRule.MinApplyQty) || DEFAULT_HOLOGRAM.MinApplyQty; }
  get applyMultiple(): number { return Number(this.selectedRule.ApplyMultiple) || DEFAULT_HOLOGRAM.ApplyMultiple; }

  /** Step 2 note when the selected PO / challan cannot reach the minimum. */
  get step0ShortMessage(): string {
    if (!this.purchaseOrderArray.length || !this.challanArray.length) return '';
    if (this.maxApplicableQuantity >= this.minApplyQty) return '';
    const min = this.minApplyQty.toLocaleString('en-IN');
    const poLeft = this.totalQuantity.toLocaleString('en-IN');
    const chLeft = this.totalHologramLabels.toLocaleString('en-IN');
    return `Minimum ${min} EAL is required. Selected PO remaining: ${poLeft}, challan allows: ${chLeft}. Select more PO / challan.`;
  }

  /** Labels this application can ask for: the smaller of PO remaining and what the challan pays for. */
  get maxApplicableQuantity(): number {
    // whole spools only; a PO below the minimum may give exactly the minimum (rest from the next PO)
    return this.allowedMax(this.totalQuantity, this.selectedPending, this.totalHologramLabels, this.minApplyQty, this.applyMultiple);
  }

  totalQuantityValidator() {
    return (formArray: FormArray) => {
      // runs once while the form is still being built (constructor) – nothing to check yet
      if (!this.applicationForm || !this.purchaseOrderArray) return null;
      const total = formArray.controls.reduce((sum: number, control: AbstractControl) => {
        const qty = control.get('quantity')?.value;
        return sum + (qty ? +qty : 0);
      }, 0);

      // Available limit: PO (with the minimum / shortfall rule) and what the challans pay for
      const maxAllowed = this.maxApplicableQuantity;
      return total <= maxAllowed ? null : { exceedsAvailable: true };
    };
  }

  asFormGroup(control: AbstractControl): FormGroup {
    return control as FormGroup;
  }

  resetForm() {
    this.applicationForm.reset();
    this.purchaseOrderArray.clear();
    this.challanArray.clear();
    this.quantities.clear();
    this.poFilters.ealType = '';
    this.qaUnitKey = ''; this.qaTypeId = null; this.qaQty = null; this.qaMessage = ''; this.qaOk = false; this.qaShown = false;
    this.currentStep2 = 0;
    this.getCurrentFinancialYear();
    this.loadSupplierDetails();
  }
}