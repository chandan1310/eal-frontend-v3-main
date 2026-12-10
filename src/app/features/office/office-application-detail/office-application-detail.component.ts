import { inject as injectFv } from '@angular/core';
import { FileViewerService } from '../../../shared/services/file-viewer.service';
import { HologramService, AutoAssignLine } from '../../hologram/services/hologram.service';
import { GatePassService } from '../services/gate-pass.service';
import { ChangeDetectorRef, Component, OnInit, computed, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { OfficeService } from '../services/office.service';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { CommonModule, DatePipe } from '@angular/common';
import { AttachListComponent } from '../../../shared/components/query-attachments.component';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ToastService } from '../../../core/services/toast.service';
import { StockService } from '../../stock/services/stock.service';
import { PdfSignService } from '../../../core/services/pdf-sign.service';
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import { NumberToWordsPipe } from '../../../shared/pipes/number-to-words.pipe';
import { ApprovalWorkflowService, WorkflowLabelAssignment } from '../../approval/services/approval-workflow.service';
import { PoChallanDetailComponent } from '../../../shared/components/po-challan-detail.component';
import { AuthPersonDetailComponent } from '../../../shared/components/auth-person-detail.component';

(pdfMake as any).vfs = pdfFonts.pdfMake ? pdfFonts.pdfMake.vfs : (pdfFonts as any).vfs;

declare var bootstrap: any;

@Component({
  selector: 'app-office-application-detail',
  standalone: true,
  imports: [SidebarComponent, CommonModule, FormsModule, ReactiveFormsModule, PoChallanDetailComponent, AuthPersonDetailComponent, AttachListComponent],
  templateUrl: './office-application-detail.component.html',
  styleUrl: './office-application-detail.component.css',
  providers: [DatePipe, NumberToWordsPipe]
})
export class OfficeApplicationDetailComponent implements OnInit {
  /** Images / PDFs open inside the app (no new tab, no URL shown). */
  private fileViewer = injectFv(FileViewerService);
  private hologram = injectFv(HologramService);
  private gatePass = injectFv(GatePassService);
  /** Gate Pass (issued by the Gate Keeper when the receiving OTP is verified). */
  openGatePass(mode: 'preview' | 'print' | 'download'): void { this.gatePass.openWithPermit(this.officeAppId, mode); }

  /** Assign Labels: labels picked automatically from stock (Hologram Master spool size, oldest box first). */
  autoLines: AutoAssignLine[] = [];
  autoLoading = false;
  autoError = '';
  autoComplete = false;
  officeAppId!: number;
  selectedOfficeSupplierApplication = this.Officeservice.selectedOfficeSupplierApplication;
  modeType: string = 'view';
  selectedLiquorType: string = '';
  globalStatus: string = '';
  isAssignConfirmation: boolean = false;
  stockData: any[] = [];
  tempDemandObj: any[] = [];
  enteredReceivingOtp: string = '';

  isSigning: boolean = false;
  dscPassword: string = '';
  currentSignDate: string = '';
  signerName: string = '';

  availableCertificates: any[] = [];
  selectedCertificateIndex: number = 0;
  currentSigner: any = null;

  private dynamicDistrictLookup = signal<{ [key: number]: string }>({});

  filteredPurchaseOrders: any[] = [];
  filteredChallans: any[] = [];

  // ==================== APPROVAL WORKFLOW ====================
  workflowMode = false;
  wfInfo: any = null;

  // ------------------------------------------------------------------ Remarks & History timeline
  /** Only what the approval-level officers did (Accept / Query / Reply / Reject / Final / Revert / DSC …).
   *  System moves after an admin changed the levels (REROUTED) and the applicant's submit row are left out. */
  get wfRemarkHistory(): any[] {
    const skip = new Set(['REROUTED', 'SUBMITTED']);
    return (this.wfInfo?.History || []).filter((h: any) => !skip.has(String(h?.ActionCode || '').toUpperCase()));
  }
  historyLabel(code: string): string {
    return ({
      SUBMITTED: 'Application submitted', APPROVED: 'Forwarded', LABELS_ASSIGNED: 'Labels assigned',
      QUERY: 'Query raised', QUERY_REPLY: 'Query answered', SUPPLIER_QUERY: 'Query to supplier', SUPPLIER_REPLY: 'Supplier replied',
      REJECTED: 'Rejected', FINAL_APPROVED: 'Final accepted', FINAL_DELEGATED: 'Reverted (final work given)',
      REROUTED: 'Moved', PERMIT_GENERATED: 'Permit generated', DSC_SIGNED: 'Digitally signed', ISSUED: 'Permit issued'
    } as Record<string, string>)[String(code || '').toUpperCase()] || code || '-';
  }
  /** One plain sentence: who did what to whom, e.g. "Distilleries Officer sent a query to Supplier". */
  historyTitle(h: any): string {
    const c = String(h?.ActionCode || '').toUpperCase();
    const from = h?.LevelName || 'Officer';
    const to = h?.NextLevelName || '';
    switch (c) {
      case 'APPROVED':
        if (to && to === this.wfInfo?.FinalLevelName) return `${from} Approved – Sent to ${to}`;
        return to ? `${from} Forwarded to ${to}` : `${from} Forwarded`;
      case 'LABELS_ASSIGNED': return `${from} Assigned Labels`;
      case 'QUERY': return to ? `${from} Query to ${to}` : `${from} Query`;
      case 'QUERY_REPLY': return to ? `${from} Replied to ${to}` : `${from} Replied`;
      case 'SUPPLIER_QUERY': return `${from} Query to Supplier`;
      case 'SUPPLIER_REPLY': return `Supplier Replied to ${to || from}`;
      case 'REJECTED': return `${from} Rejected`;
      case 'FINAL_APPROVED': return `${from} Final Accepted`;
      case 'FINAL_DELEGATED': return to ? `${from} Reverted to ${to}` : `${from} Reverted`;
      case 'DSC_SIGNED': return `${from} Digitally Signed`;
      case 'PERMIT_GENERATED': return `${from} Generated Permit`;
      case 'ISSUED': return 'Permit Issued';
      default: return this.historyLabel(c);
    }
  }

  /** Who actually did it: officer name (designation); for the supplier's own reply, the company name. */
  historyBy(h: any): string {
    if (String(h?.ActionCode || '').toUpperCase() === 'SUPPLIER_REPLY') {
      const company = this.selectedOfficeSupplierApplication()?.Company_name;
      return company ? `${company} (Supplier)` : 'Supplier';
    }
    const name = h?.ActionByName || '-';
    return h?.Designation ? `${name} (${h.Designation})` : name;
  }

  historyTone(code: string): string {
    const c = String(code || '').toUpperCase();
    if (c === 'REJECTED') return 'tone-red';
    if (c.includes('QUERY') || c === 'FINAL_DELEGATED') return 'tone-amber';
    if (c.includes('REPLY')) return 'tone-blue';
    if (['FINAL_APPROVED', 'DSC_SIGNED', 'ISSUED', 'PERMIT_GENERATED'].includes(c)) return 'tone-green';
    return 'tone-default';
  }
  historyIcon(code: string): string {
    const c = String(code || '').toUpperCase();
    return ({
      SUBMITTED: 'fa-paper-plane', APPROVED: 'fa-check', LABELS_ASSIGNED: 'fa-tags', QUERY: 'fa-question', QUERY_REPLY: 'fa-reply',
      SUPPLIER_QUERY: 'fa-question', SUPPLIER_REPLY: 'fa-reply', REJECTED: 'fa-times', FINAL_APPROVED: 'fa-gavel',
      FINAL_DELEGATED: 'fa-undo', REROUTED: 'fa-random', PERMIT_GENERATED: 'fa-file-text-o', DSC_SIGNED: 'fa-pencil', ISSUED: 'fa-certificate'
    } as Record<string, string>)[c] || 'fa-circle';
  }
  wfBusy = false;
  remarks = '';

  displayDistrictName = computed(() => {
    const app = this.selectedOfficeSupplierApplication();
    if (!app) return 'Loading District...';

    if (app.DistrictName || app.Dist_Name || app.districtName) {
      return app.DistrictName || app.Dist_Name || app.districtName;
    }

    if (app.District && isNaN(Number(app.District))) {
      return app.District;
    }

    const id = Number(app.District);
    if (!id || isNaN(id)) {
      const match = (app.Address || '').match(/District\s*-\s*([^,()]+)/i);
      return match ? match[1].trim() : (app.District || '-');
    }

    const lookupMap = this.dynamicDistrictLookup();
    return lookupMap[id] || `District (${id})`;
  });

  actions = [
    { label: 'Approve', value: 'approved', status: 5, class: 'btn-success', show: false },
    { label: 'Reject', value: 'rejected', status: 4, class: 'btn-danger', show: false },
    { label: 'Generate Permit', value: 'completed', status: 6, class: 'btn-dark', show: false },
  ];

  filters = {
    financialYear: null,
    month: null,
    ealTypeId: null,
    stockStatus: 'In Stock',
    boxId: null,
  };

  constructor(
    private fb: FormBuilder,
    private Officeservice: OfficeService,
    private route: ActivatedRoute,
    private router: Router,
    private toastService: ToastService,
    private stockService: StockService,
    private cdr: ChangeDetectorRef,
    private pdfSignService: PdfSignService,
    private datePipe: DatePipe,
    private numberToWordsPipe: NumberToWordsPipe,
    private approvalWorkflowService: ApprovalWorkflowService
  ) { }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    this.officeAppId = idParam ? Number(idParam) : 0;

    if (!this.officeAppId || isNaN(this.officeAppId)) {
      this.router.navigate(['/officeapplication']);
      return;
    }

    this.loadDistrictMasterLookup();

    const currentApp = this.selectedOfficeSupplierApplication() || {};
    this.filteredPurchaseOrders = [];
    this.filteredChallans = [];

    const rawOrders = currentApp.EALPurchaseOrderFLs ||
      currentApp.EALPurchaseOrderCLs ||
      currentApp.PurchaseOrders ||
      currentApp.purchaseOrders ||
      currentApp.PurchaseOrderDetails ||
      [];

    if (rawOrders && rawOrders.length > 0) {
      const appOrders = rawOrders.filter((po: any) => {
        const pId = Number(po.AppId || po.appId || po.ApplicationId || po.Id || po.DetailId || 0);
        return pId === this.officeAppId || pId === Number(currentApp.AppId) || pId === 0;
      });

      const finalOrders = appOrders.length > 0 ? appOrders : rawOrders;

      this.filteredPurchaseOrders = finalOrders.map((po: any) => ({
        PODate: po.PODate || po.PurchaseOrderDate || po.CreatedAt || po.CreatedDate || null,
        PurchaseOrderNo: po.PurchaseOrderNo || po.PurchaseOrderNumber || po.PoNumber || po.PoNo || '-',
        TotalQty: Number(po.TotalQty || po.Quantity || po.Qty || 0),
        RemainingQty: (po.RemainingQty !== undefined && po.RemainingQty !== null && po.RemainingQty !== 'null')
          ? Number(po.RemainingQty)
          : Number(po.BalanceQty ?? 0),
        ValidUpto: po.ValidUpto || po.ValidityDate || null,
        Status: po.Status || po.poStatus || ''
      }));
    } else {
      const appIdToQuery = currentApp.AppId || this.officeAppId;
      this.Officeservice.getLabelAssignmentDetailsAPI({ "AppId": Number(appIdToQuery) }).subscribe({
        next: (res: any) => {
          const pos = res?.PurchaseOrders ||
            res?.EALPurchaseOrderFLs ||
            res?.EALPurchaseOrderCLs ||
            res?.Data?.PurchaseOrders ||
            res?.Table1 ||
            [];
          if (pos && pos.length > 0) {
            this.filteredPurchaseOrders = pos.map((po: any) => ({
              PODate: po.PODate || po.PurchaseOrderDate || po.CreatedAt || null,
              PurchaseOrderNo: po.PurchaseOrderNo || po.PurchaseOrderNumber || po.PoNumber || '-',
              TotalQty: Number(po.TotalQty || po.Quantity || 0),
              RemainingQty: Number(po.RemainingQty ?? 0),
              ValidUpto: po.ValidUpto || po.ValidityDate || null,
              Status: po.Status || po.poStatus || ''
            }));
          } else {
            this.filteredPurchaseOrders = [];
          }
          this.cdr.detectChanges();
        }
      });
    }

    let rawChallans = currentApp.EALChallanFLs || currentApp.EALChallanCLs || currentApp.Challans || [];

    if (rawChallans && rawChallans.length > 0) {
      this.filteredChallans = rawChallans.map((ch: any) => ({
        ChallanDate: ch.ChallanDate || ch.challanDate || ch.CreatedAt,
        ChallanNo: ch.ChallanNo || ch.challanNo || ch.ChallanNumber,
        ChallanAmount: ch.ChallanAmount ?? ch.Amount ?? ch.amount ?? null,
        RemainingAmount: ch.RemainingAmount ?? null,
        Status: ch.Status || ch.status || ''
      }));
    } else {
      this.Officeservice.getLabelAssignmentDetailsAPI({ "AppId": this.officeAppId }).subscribe({
        next: (res: any) => {
          if (res) {
            const challanList = Array.isArray(res) ? res : (res.Challans || res.EALChallanFLs || res.Table2 || res.challans || []);
            if (challanList.length > 0) {
              this.filteredChallans = challanList.map((ch: any) => ({
                ChallanDate: ch.ChallanDate || ch.CreatedAt,
                ChallanNo: ch.ChallanNo || ch.ChallanNumber,
                ChallanAmount: ch.ChallanAmount ?? ch.Amount ?? ch.amount ?? null,
                RemainingAmount: ch.RemainingAmount ?? null,
                Status: ch.Status || ch.status || ''
              }));
              this.cdr.detectChanges();
            }
          }
        }
      });
    }

    this.getLabelAssignmentDetails();
    this.updateActions();
    this.loadWorkflow();
    this.cdr.detectChanges();
  }

  private loadWorkflow(): void {
    this.approvalWorkflowService.getMyContext().subscribe(ctx => {
      if (!ctx?.WorkflowEnabled) return;
      this.workflowMode = true;
      this.updateActions();
      this.approvalWorkflowService.getApplicationWorkflow(this.officeAppId).subscribe({
        next: (info: any) => {
          this.wfInfo = info;
          this.workflowMode = !!info?.WorkflowEnabled;
          this.updateActions();
          this.applySavedLabels();
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.toastService.show(err?.error?.message || 'Unable to load approval workflow details.', { class: 'danger' });
          this.cdr.detectChanges();
        }
      });
    });
  }

  /** Open query: a later level sent the application back to this level with a question. */
  get wfOpenQuery(): any {
    return this.wfInfo?.OpenQuery || null;
  }

  get wfRemarksPlaceholder(): string {
    if (this.wfOpenQuery) return `Write your reply to ${this.wfOpenQuery.LevelName} (or your question for ${this.wfInfo?.PreviousLevelName || 'the previous level'})...`;
    if (this.wfPermissions.CanQuery) return `Enter remarks. To send it back to ${this.wfInfo?.PreviousLevelName || 'the previous level'}, write the query here and press Query...`;
    return 'Enter remark...';
  }

  /** This level approves (the next level is the last one – Additional Commissioner → Commissioner). */
  get wfApproveStep(): boolean {
    if (this.wfOpenQuery || !this.wfInfo?.CurrentLevel || !this.wfInfo?.NextLevelName) return false;
    return this.wfInfo.NextLevelName === this.wfInfo?.FinalLevelName;
  }

  /** This is the last active level (no next level): Accept = Final Accept → Sign & Generate Permit. */
  get wfIsLastLevel(): boolean {
    return !this.wfOpenQuery && !!this.wfInfo?.CurrentLevel && (!!this.wfInfo.CurrentLevel.IsFinal || !this.wfInfo?.NextLevelName);
  }

  get wfPermissions(): any {
    return this.wfInfo?.Permissions || {};
  }

  get wfIsApprovalStage(): boolean {
    return this.workflowMode && this.wfInfo?.Stage === 'APPROVAL' && !!this.wfInfo?.CurrentLevel;
  }

  /** Final level, tab "Permit Generate & Digital Sign" (application final-approved, not yet issued). */
  get wfIsPermitStage(): boolean {
    return this.workflowMode && this.wfInfo?.Stage === 'PERMIT_DSC';
  }

  /** Issued or Completed (permit done). */
  get wfAfterIssue(): boolean {
    return this.workflowMode && (this.wfInfo?.Stage === 'ISSUED' || this.wfInfo?.Stage === 'COMPLETED');
  }

  // ---- one button: Digital Sign, then Generate Permit straight after a successful signature
  private autoGenerateAfterSign = false;
  handoverOtp = '';
  otpSent = false;
  otpBusy = false;

  /** One button: not signed → DSC sign, then permit straight after; already signed → only generate the permit. */
  signAndGenerate(): void {
    if (this.wfPermissions.CanSign) {
      this.autoGenerateAfterSign = true;
      this.openAdobeSignModal();
    } else if (this.wfPermissions.CanGeneratePermit) {
      this.executeGeneratePermit();
    }
  }

  sendHandoverOtp(): void {
    this.otpBusy = true;
    this.Officeservice.sendReceivingOtp({ AppId: Number(this.officeAppId) }).subscribe({
      next: (res: any) => { this.otpBusy = false; this.otpSent = true; this.toastService.show(res?.message || 'OTP sent.', { class: 'success' }); this.cdr.detectChanges(); },
      error: (err: any) => { this.otpBusy = false; this.toastService.show(err?.error?.message || 'Could not send OTP.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  verifyHandoverOtp(): void {
    const otp = (this.handoverOtp || '').trim();
    if (otp.length !== 6) { this.toastService.show('Please enter the 6-digit OTP.', { class: 'danger' }); return; }
    this.otpBusy = true;
    this.Officeservice.verifyReceivingOtp({ AppId: Number(this.officeAppId), Otp: otp }).subscribe({
      next: (res: any) => {
        this.otpBusy = false; this.handoverOtp = '';
        this.toastService.show(res?.message || 'OTP verified. Application completed.', { class: 'success' });
        this.loadWorkflow();
      },
      error: (err: any) => { this.otpBusy = false; this.toastService.show(err?.error?.message || 'OTP verification failed.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  get wfPermitDsc(): any {
    return this.wfInfo?.PermitDsc || {};
  }

  /** The logged-in user is the final authority for this application (the API grants one of the two steps). */
  get wfCanActOnPermit(): boolean {
    return this.wfIsPermitStage && (!!this.wfPermissions.CanSign || !!this.wfPermissions.CanGeneratePermit);
  }

  get wfRemarksMandatory(): boolean {
    return this.wfIsApprovalStage && !!this.wfPermissions.RemarksMandatory;
  }

  /** The Assign Labels level (Section) – no longer always the first level (Distilleries Office can come before it). */
  private isFirstWorkflowLevel(): boolean {
    if (!this.workflowMode || !this.wfInfo?.CurrentLevel) return false;
    return !!this.wfPermissions?.CanAssignLabels;
  }

  // ------------------------------------------------------------------ give final power for this application
  delegateOpen = false;
  delegateTargetId: number | null = null;
  delegateRemarks = '';

  /** The one level below that would get the final work (Commissioner → Addl. Commissioner → DEO → ADO). */
  get delegateTargetName(): string {
    return this.wfPermissions?.DelegateTargets?.[0]?.LevelName || 'the level below';
  }

  openDelegate(): void {
    this.delegateTargetId = Number(this.wfPermissions?.DelegateTargets?.[0]?.LevelId) || null;
    this.delegateRemarks = '';
    this.delegateOpen = true;
  }

  /** Revert the final work one level down (the level holding it cannot do Final Accept / Digital Sign / Permit). */
  delegateFinal(): void {
    const fromId = Number(this.wfPermissions?.DelegateFromLevelId);
    if (!fromId || !this.delegateTargetId || !this.delegateRemarks?.trim()) return;
    this.wfBusy = true;
    this.approvalWorkflowService.delegateFinal({
      AppId: this.officeAppId, LevelId: fromId, TargetLevelId: Number(this.delegateTargetId), Remarks: this.delegateRemarks.trim()
    }).subscribe({
      next: (res: any) => {
        this.wfBusy = false;
        this.delegateOpen = false;
        this.toastService.show(res?.message || 'Reverted.', { class: 'success' });
        this.router.navigate(['/officeapplication']);
      },
      error: (err) => {
        this.wfBusy = false;
        this.toastService.show(err?.error?.message || 'Unable to revert.', { class: 'danger' });
        this.loadWorkflow();
      }
    });
  }

  // First Level (Section) ONLY: Assign Labels
  canShowAssignLabels(): boolean {
    if (this.workflowMode) {
      return this.wfIsApprovalStage && this.isFirstWorkflowLevel() && !!this.wfPermissions.CanAssignLabels;
    }
    const app = this.selectedOfficeSupplierApplication();
    return app?.Status == '1' || app?.Status == '3';
  }

  // Final level ONLY (position in the sequence, decided by the API): Step 1 Digital Sign
  canShowDigitalSign(): boolean {
    if (this.workflowMode) {
      return this.wfIsPermitStage && !!this.wfPermissions.CanSign;
    }
    const app = this.selectedOfficeSupplierApplication();
    return app?.Status == 6 || app?.Status == '6';
  }

  private applySavedLabels(): void {
    const saved: WorkflowLabelAssignment[] = this.wfInfo?.AssignedLabels || [];
    const demands = this.selectedOfficeSupplierApplication()?.DemandDataObject;
    if (!saved.length || !demands || this.wfPermissions.CanAssignLabels) return;
    demands.forEach((demand: any) => {
      const match = saved.find(s => String(s.DetailId) === String(demand.detailId))
        || saved.find(s => String(s.EalTypeId) === String(demand.id));
      if (!match) return;
      demand.rangeDisplay_text = (match.Ranges || []).map(r => `${r.Start} - ${r.End}`).join(', ');
      demand.assignedQuantity = (match.Ranges || []).reduce((sum, r) => sum + (Number(r.End) - Number(r.Start) + 1), 0);
    });
  }

  historyActionLabel(code: string): string {
    switch (code) {
      case 'SUBMITTED': return 'Application Submitted';
      case 'LABELS_ASSIGNED': return 'Labels Assigned';
      case 'APPROVED': return 'Approved';
      case 'FINAL_APPROVED': return 'Final Approved';
      case 'REJECTED': return 'Rejected';
      case 'QUERY': return 'Query raised';
      case 'QUERY_REPLY': return 'Query replied';
      case 'REROUTED': return 'Re-routed by Administrator';
      case 'FINAL_DELEGATED': return 'Final work reverted';
      case 'PERMIT_GENERATED': return 'Permit Generated';
      case 'DSC_SIGNED': return 'Digitally Signed';
      case 'ISSUED': return 'Issued';
      default: return code || '-';
    }
  }

  historyActionClass(code: string): string {
    switch (code) {
      case 'REJECTED': return 'bg-danger';
      case 'QUERY': return 'bg-warning text-dark';
      case 'QUERY_REPLY': return 'bg-info text-dark';
      case 'APPROVED': case 'FINAL_APPROVED': return 'bg-success';
      case 'FINAL_DELEGATED': return 'bg-success';
      case 'LABELS_ASSIGNED': case 'REROUTED': return 'bg-info text-dark';
      case 'PERMIT_GENERATED': case 'DSC_SIGNED': case 'ISSUED': return 'bg-primary';
      default: return 'bg-secondary';
    }
  }

  openWorkflowConfirm(kind: 'wf-accept' | 'wf-final' | 'wf-reject' | 'wf-query'): void {
    if (kind === 'wf-reject' && !this.remarks?.trim()) {
      this.toastService.show('Please enter the reason before rejecting.', { class: 'danger' });
      return;
    }
    if (kind === 'wf-query' && !this.remarks?.trim()) {
      this.toastService.show('Please write your query in the box above.', { class: 'danger' });
      return;
    }
    if ((kind === 'wf-accept' || kind === 'wf-final') && this.wfRemarksMandatory && !this.remarks?.trim()) {
      this.toastService.show(this.wfOpenQuery
        ? 'Please write your reply to the query.'
        : 'Please enter the status before approving.', { class: 'danger' });
      return;
    }
    if (kind === 'wf-accept' && this.isFirstWorkflowLevel() && this.firstLevelMustSendLabels() && !this.validateLabelAssignmentVolume()) {
      return;
    }
    this.onActionClick({ value: kind });
  }

  /** First level: labels are required unless they were already assigned (sequence changed mid-way) and not re-picked. */
  private firstLevelMustSendLabels(): boolean {
    return !this.wfPermissions.LabelsAlreadyAssigned || this.collectAssignedLabels().length > 0;
  }

  openGeneratePermitConfirm(): void {
    if (!this.wfPermissions.CanGeneratePermit) {
      this.toastService.show('Complete the Digital Sign first. Generate Permit is enabled after a successful signature.', { class: 'danger' });
      return;
    }
    this.onActionClick({ value: 'wf-generate' });
  }

  private executeGeneratePermit(): void {
    this.wfBusy = true;
    this.approvalWorkflowService.generatePermit({ AppId: this.officeAppId, Remarks: this.remarks?.trim() || undefined }).subscribe({
      next: (res: any) => {
        this.wfBusy = false;
        this.cancelModalAction('wf-generate');
        this.toastService.show(res?.message || 'Permit generated and issued.', { class: 'success' });
        this.router.navigate(['/officeapplication']);
      },
      error: (err) => {
        this.wfBusy = false;
        this.cancelModalAction('wf-generate');
        const why = [err?.error?.message, err?.error?.error].filter(Boolean).join(' – ');
        console.error('Generate permit failed:', err?.status, err?.error);
        this.toastService.show(why || 'Permit generation failed. The application was not issued.', { class: 'danger' });
        this.loadWorkflow();
      }
    });
  }

  private collectAssignedLabels(): WorkflowLabelAssignment[] {
    const demands = this.selectedOfficeSupplierApplication()?.DemandDataObject || [];
    return demands
      .filter((d: any) => (d.numbering || []).length > 0)
      .map((d: any) => ({
        DetailId: Number(d.detailId),
        EalTypeId: Number(d.id),
        Ranges: (d.numbering || []).map((n: any) => ({
          BoxNo: n.BoxNo != null ? String(n.BoxNo) : (n.boxId != null ? String(n.boxId) : undefined),
          SpoolId: n.spoolId != null ? Number(n.spoolId) : undefined,
          Start: Number(n.start),
          End: Number(n.end)
        }))
      }));
  }

  private executeWorkflowAction(kind: string): void {
    const level = this.wfInfo?.CurrentLevel;
    if (!level) return;
    if (kind === 'wf-accept' && !this.wfPermissions.CanAccept) {
      this.toastService.show('You are not allowed to approve this application at the current level.', { class: 'danger' });
      return;
    }
    if (kind === 'wf-final' && !this.wfPermissions.CanFinalApprove) {
      this.toastService.show('This level cannot give the final approval.', { class: 'danger' });
      return;
    }
    if (kind === 'wf-reject' && !this.wfPermissions.CanReject) {
      this.toastService.show('Only a level with final authority can reject. Use Query to send it back.', { class: 'danger' });
      return;
    }
    if (kind === 'wf-query' && !this.wfPermissions.CanQuery) {
      this.toastService.show('You cannot raise a query at this level.', { class: 'danger' });
      return;
    }
    const payload: any = { AppId: this.officeAppId, LevelId: level.LevelId, Remarks: this.remarks?.trim() || '' };
    // Only the first level ever sends labels; the API rejects labels from any other level.
    if (kind === 'wf-accept' && this.isFirstWorkflowLevel() && this.wfPermissions.CanAssignLabels) {
      const labels = this.collectAssignedLabels();
      if (labels.length) payload.Labels = labels;
    }

    if (kind === 'wf-final') payload.FinalApprove = true;

    const call$ = kind === 'wf-accept' || kind === 'wf-final'
      ? this.approvalWorkflowService.accept(payload)
      : kind === 'wf-query'
        ? this.approvalWorkflowService.query(payload)
        : this.approvalWorkflowService.reject(payload);

    this.wfBusy = true;
    call$.subscribe({
      next: (res: any) => {
        this.wfBusy = false;
        this.cancelModalAction(kind);
        this.toastService.show(res?.message || 'Workflow updated successfully.', { class: 'success' });
        this.router.navigate(['/officeapplication']);
      },
      error: (err) => {
        this.wfBusy = false;
        this.cancelModalAction(kind);
        this.toastService.show(err?.error?.message || 'Workflow action failed.', { class: 'danger' });
        this.loadWorkflow();
      }
    });
  }

  /** Every demand line must get exactly the applied quantity before the first level can accept. */
  private validateLabelAssignmentVolume(): boolean {
    const demand = this.selectedOfficeSupplierApplication()?.DemandDataObject || [];
    for (const d of demand) {
      const assigned = (d.numbering || []).reduce((s: number, n: any) => s + (Number(n.end) - Number(n.start) + 1), 0);
      if (assigned <= 0) {
        this.toastService.show(`Assign labels for ${d.type} first (Assign Labels).`, { class: 'danger' });
        return false;
      }
      if (Number(d.qty) > 0 && assigned < Number(d.qty)) {
        this.toastService.show(`${d.type}: only ${assigned.toLocaleString('en-IN')} of ${Number(d.qty).toLocaleString('en-IN')} labels are assigned. Not enough stock.`, { class: 'danger' });
        return false;
      }
    }
    return true;
  }


  private loadDistrictMasterLookup(): void {
    this.stockService.getDistricts().subscribe({
      next: (data: any[]) => {
        if (data && data.length > 0) {
          const mappedLookup: { [key: number]: string } = {};
          data.forEach((dist: any) => {
            const id = dist.dist_Id || dist.dist_id || dist.Dist_Id;
            const name = dist.dist_Name || dist.Dist_Name;
            if (id && name) {
              mappedLookup[Number(id)] = name;
            }
          });
          this.dynamicDistrictLookup.set(mappedLookup);
        }
      },
      error: () => console.error('Failed loading active system master districts.')
    });
  }

  getLabelAssignmentDetails() {
    const appId = this.selectedOfficeSupplierApplication()?.AppId || this.officeAppId;
    let payload = { "AppId": appId };

    this.Officeservice.getLabelAssignmentDetailsAPI(payload).subscribe({
      next: (response: any) => {
        const app = this.selectedOfficeSupplierApplication();
        const currentStatus = Number(app?.Status || app?.StatusName?.Status_Id || 0);

        const stockEntries: any[] = Array.isArray(response)
          ? response
          : (response?.StockEntries || response?.Data || response?.DemandDataObject || response?.Details || []);

        if (app && app.DemandDataObject) {
          app.DemandDataObject.forEach((demand: any) => {
            const demandId = String(demand.id || '').trim();
            const demandType = String(demand.type || '').toUpperCase();

            const match = stockEntries.find((item: any) => {
              const itemEalId = String(item.EALType || item.ealType || item.EalTypeId || item.id || '').trim();
              const itemTypeName = String(item.TypeName || item.type || item.Classification || '').toUpperCase();
              return (itemEalId && itemEalId === demandId) ||
                (demandType.includes('SPIRIT') && (itemTypeName.includes('SPIRIT') || itemEalId === '1')) ||
                (demandType.includes('MALT') && (itemTypeName.includes('MALT') || itemEalId === '2'));
            });

            if (match && (match.StartNo || match.StartNoSpirit || match.StartNoMalt || match.Start_No || match.FromNo || match.startNo)) {
              const startNum = match.StartNo ?? match.StartNoSpirit ?? match.StartNoMalt ?? match.Start_No ?? match.FromNo ?? match.startNo;
              const endNum = match.EndNo ?? match.EndNoSpirit ?? match.EndNoMalt ?? match.End_No ?? match.ToNo ?? match.endNo;
              const approvedQty = match.TotalQty ?? match.assignedQuantity ?? match.Approve_fl_spirit_qty ?? match.Approve_fl_malt_qty ?? match.Quantity ?? match.total;

              demand.assignedQuantity = Number(approvedQty) || Number(demand.qty);
              demand.rangeDisplay_text = `${startNum} - ${endNum}`;
            } else if (response?.StartNoSpirit || response?.StartNoMalt || response?.Start_No_Spirit || response?.Start_No_Malt) {
              if (demandType.includes('SPIRIT') || demandId === '1') {
                const s = response?.StartNoSpirit || response?.FromNoSpirit || response?.Start_No_Spirit;
                const e = response?.EndNoSpirit || response?.ToNoSpirit || response?.End_No_Spirit;
                if (s && e) demand.rangeDisplay_text = `${s} - ${e}`;
              } else if (demandType.includes('MALT') || demandId === '2') {
                const s = response?.StartNoMalt || response?.FromNoMalt || response?.Start_No_Malt;
                const e = response?.EndNoMalt || response?.ToNoMalt || response?.End_No_Malt;
                if (s && e) demand.rangeDisplay_text = `${s} - ${e}`;
              }
              demand.assignedQuantity = demand.assignedQuantity > 0 ? demand.assignedQuantity : Number(demand.qty);
            } else if (demand.numbering && demand.numbering.length > 0) {
              const ranges = demand.numbering.map((r: any) => `${r.start} - ${r.end}`);
              demand.rangeDisplay_text = ranges.join(', ');
              demand.assignedQuantity = demand.numbering.reduce((sum: number, r: any) => sum + (Number(r.end) - Number(r.start) + 1), 0);
            } else {
              demand.assignedQuantity = demand.assignedQuantity || 0;
              demand.rangeDisplay_text = demand.rangeDisplay_text || 'No Labels Mapped Yet';
            }
          });
        }
        this.applySavedLabels();
        this.cdr.detectChanges();
      },
      error: () => {
        // No made-up numbers: show only what was really assigned (saved labels are applied below)
        const app = this.selectedOfficeSupplierApplication();
        if (app && app.DemandDataObject) {
          app.DemandDataObject.forEach((demand: any) => {
            demand.assignedQuantity = demand.assignedQuantity || 0;
            demand.rangeDisplay_text = demand.rangeDisplay_text || 'No Labels Mapped Yet';
          });
          this.applySavedLabels();
          this.cdr.detectChanges();
        }
      }
    });
  }

  labelAssignment(type: string) {
    if (type === 'confirmAssign') {
      if (!this.canShowAssignLabels()) {
        this.toastService.show('Label assignment is available only at the first workflow level.', { class: 'danger' });
        return;
      }
      this.isAssignConfirmation = true;
      const app = this.selectedOfficeSupplierApplication();
      if (app && app.DemandDataObject) {
        app.DemandDataObject.forEach((demand: any) => {
          const ranges = demand.numbering || [];
          if (ranges.length > 0) {
            const rangeStrings = ranges.map((r: any) => `${r.start} - ${r.end}`);
            demand.rangeDisplay_text = rangeStrings.join(', ');
          }
        });
      }
    } else {
      this.isAssignConfirmation = false;
      // Cancel / ×: undo unsaved picks. Restore only when a backup exists, and tolerate demands
      // without labels yet (numbering undefined) – this used to throw and the modal never closed.
      const app = this.selectedOfficeSupplierApplication();
      if (app && Array.isArray(this.tempDemandObj) && this.tempDemandObj.length) {
        app.DemandDataObject = this.tempDemandObj.map(d => ({ ...d, numbering: [...(d.numbering || [])] }));
      }
    }

    this.closeAssignModal();
    this.cdr.detectChanges();
  }

  /** Always closes the Assign Labels modal, even if Bootstrap lost its instance. */
  private closeAssignModal(): void {
    const modalEl = document.getElementById('assignModal');
    if (!modalEl) return;
    try {
      const instance = bootstrap.Modal.getInstance(modalEl) || bootstrap.Modal.getOrCreateInstance(modalEl);
      instance.hide();
    } catch { /* fall through to the manual clean-up */ }
    modalEl.classList.remove('show');
    modalEl.style.display = 'none';
    modalEl.setAttribute('aria-hidden', 'true');
    document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  }

  getModalTitle(status: string): string {
    if (status === 'wf-generate') return 'Generate Permit';
    if (status === 'wf-final') return `Final approval at ${this.wfInfo?.CurrentLevel?.LevelName || 'this level'}`;
    if (status === 'wf-accept') return this.wfOpenQuery
      ? `Reply to ${this.wfOpenQuery.LevelName}`
      : this.wfIsLastLevel
        ? `Final Accept at ${this.wfInfo?.CurrentLevel?.LevelName || 'this level'}`
      : this.wfApproveStep
        ? `Final Accept – send to ${this.wfInfo?.NextLevelName}`
        : `Forward to ${this.wfInfo?.NextLevelName || 'the next level'}`;
    if (status === 'wf-reject') return `Reject at ${this.wfInfo?.CurrentLevel?.LevelName || 'this level'}`;
    if (status === 'wf-query') return `Raise query at ${this.wfInfo?.CurrentLevel?.LevelName || 'this level'}`;
    if (status === 'approved') return 'Approve Application';
    if (status === 'rejected') return 'Reject Application';
    if (status === 'completed') return 'Complete Application';
    return 'Confirmation';
  }

  getModalMessage(status: string): string {
    if (status === 'wf-final') {
      return `Give the FINAL approval here? The application will not go to ${this.wfInfo?.NextLevelName || 'the next level'}; `
        + 'it moves to Permit Generate & Digital Sign at your level.';
    }
    if (status === 'wf-accept') {
      if (this.wfOpenQuery) return `Send your reply back to ${this.wfOpenQuery.LevelName}?`;
      if (this.wfApproveStep) return `Final Accept this application and send it to ${this.wfInfo.NextLevelName}?`;
      return this.wfInfo?.NextLevelName
        ? `Forward this application to ${this.wfInfo.NextLevelName}?`
        : 'This is the final approval level. Final Accept and move the application to Sign & Generate Permit?';
    }
    if (status === 'wf-generate') {
      return 'Generate the final permit for this digitally signed application? A permit number is assigned and the application moves to Issued.';
    }
    if (status === 'wf-reject') return 'Reject this application? Further processing will stop.';
    if (status === 'wf-query') {
      const prev = this.wfInfo?.PreviousLevelName || 'the previous level';
      return `Send this application to ${prev} with your query? `
        + `${prev} will reply (or ask the level before them) and it comes back to you.`;
    }
    if (status === 'approved') return 'Are you sure you want to approve this application?';
    if (status === 'rejected') return 'Are you sure you want to reject this application?';
    if (status === 'completed') return 'Are you sure you want to mark this application as completed?';
    return 'Are you sure you want to process this transaction?';
  }

  get filteredStockData() {
    return this.stockData.filter(box => String(box.ealTypeId) === String(this.selectedLiquorType));
  }

  get hasMatchingStock(): boolean {
    return this.filteredStockData.length > 0;
  }

  trackByBox = (index: number, box: any) => box.BoxNo;
  trackByEntry = (index: number, entry: any) => entry.StartNo;
  isEmptyObject = (obj: any) => !obj || Object.keys(obj).length === 0;
  filteredActions = () => this.actions.filter(action => action.show);

  goBack() { this.router.navigate(['/officeapplication']); }

  previewDraftPermit(): void {
    const baseApp = this.selectedOfficeSupplierApplication() || {};

    const liveAppData = {
      ...baseApp,
      DistrictName: this.displayDistrictName(),
      District: this.displayDistrictName(),
      DemandDataObject: baseApp.DemandDataObject || []
    };

    try {
      const docDefinition = this.buildFullApplicationDocDefinition(liveAppData);

      pdfMake.createPdf(docDefinition).getBlob((blob: Blob) => {
        this.fileViewer.openBlob(blob, `Application ${liveAppData.EalApplicationNo || ''}`.trim(), {
          type: 'application/pdf',
          downloadName: `Permit_Preview_${String(liveAppData.EalApplicationNo || this.officeAppId).replace(/\//g, '_')}.pdf`
        });
      });
    } catch (e) {
      console.error('Error opening preview:', e);
      this.toastService.show('Preview generate error occurred.', { class: 'danger' });
    }
  }

  updateActions() {
    if (this.workflowMode) {
      // Accept / Reject and Digital Sign → Generate Permit have their own workflow controls.
      this.actions.forEach(a => a.show = false);
      return;
    }
    const statusId = this.selectedOfficeSupplierApplication()?.StatusName?.['Status_Id'] || this.selectedOfficeSupplierApplication()?.Status;
    if (statusId === 1 || statusId === 3 || statusId === '1' || statusId === '3') {
      this.actions.forEach(a => a.show = [5, 4].includes(a.status));
    } else if (statusId === 5 || statusId === '5') {
      this.actions.forEach(a => a.show = a.status === 6);
    } else {
      this.actions.forEach(a => a.show = false);
    }
  }

  async onActionClick(action: any) {
    this.globalStatus = action.value;
    setTimeout(() => {
      const modalEl = document.getElementById(this.globalStatus);
      if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }, 50);
  }

  cancelModalAction(action: string) {
    const modalEl = document.getElementById(action);
    if (modalEl) {
      const instance = bootstrap.Modal.getInstance(modalEl);
      if (instance) instance.hide();
    }
  }

  openAssignModal(type: string) {
    if (type === 'edit' && !this.canShowAssignLabels()) {
      this.toastService.show('Label assignment is available only at the first workflow level.', { class: 'danger' });
      return;
    }
    const targetId = (type === 'edit') ? 'assignModal' : 'viewAssignModal';
    setTimeout(() => {
      const modalEl = document.getElementById(targetId);
      if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();   // reuse one instance so close always works
    }, 50);

    if (type === 'edit') {
      this.loadAutoAssign();
    }
  }

  /** Asks the API for the labels of every demand line and puts them on the application (no manual ticking). */
  loadAutoAssign(): void {
    const app = this.selectedOfficeSupplierApplication();
    if (!app) return;
    this.tempDemandObj = JSON.parse(JSON.stringify(app.DemandDataObject || []));
    this.autoLoading = true; this.autoError = ''; this.autoLines = []; this.autoComplete = false;
    this.hologram.autoAssign(Number(app.AppId || this.officeAppId)).subscribe({
      next: res => {
        this.autoLines = res?.Lines || [];
        this.autoComplete = !!res?.Complete;
        app.DemandDataObject = (app.DemandDataObject || []).map((d: any) => {
          const line = this.autoLines.find(l => String(l.DetailId) === String(d.detailId))
            || this.autoLines.find(l => String(l.EalTypeId) === String(d.id));
          if (!line) return d;
          const numbering = line.Ranges.map(r => ({
            ealTypeId: line.EalTypeId, boxId: r.BoxId, BoxNo: r.BoxNo, spoolId: r.SpoolId, start: r.Start, end: r.End
          }));
          return { ...d, numbering, spoolList: numbering, assignedQuantity: line.Assigned };
        });
        this.autoLoading = false;
        this.cdr.detectChanges();
      },
      error: err => {
        this.autoLoading = false;
        this.autoError = err?.error?.message || 'Labels could not be picked from stock.';
        this.cdr.detectChanges();
      }
    });
  }

  toggleBoxSelection(box: any) {
    const demandObj = this.selectedOfficeSupplierApplication().DemandDataObject;
    const index = demandObj.findIndex((item: any) => String(item.id) === String(box.ealTypeId));
    if (index === -1) return;

    if (box.selected) {
      let remainingQty = Number(demandObj[index]['qty']) - Number(demandObj[index]['assignedQuantity']);

      if (remainingQty <= 0) {
        setTimeout(() => { box.selected = false; this.cdr.detectChanges(); });
        this.toastService.show('Applied quantity is already fulfilled.', { class: 'danger' });
        return;
      }

      box.Entries.forEach((entry: any) => {
        if (!entry.selected && remainingQty > 0) {
          let qtyToTake = Math.min(Number(entry.total), remainingQty);
          entry.selected = true;
          entry.assignedTotal = qtyToTake;
          entry.assignedEndNo = String(Number(entry.StartNo) + qtyToTake - 1);

          demandObj[index]['assignedQuantity'] += qtyToTake;
          remainingQty -= qtyToTake;
        }
      });

      box.selected = box.Entries.every((e: any) => e.selected);
    } else {
      box.Entries.forEach((entry: any) => {
        if (entry.selected) {
          let previouslyAssigned = entry.assignedTotal || entry.total;
          demandObj[index]['assignedQuantity'] = Math.max(0, demandObj[index]['assignedQuantity'] - previouslyAssigned);
          entry.selected = false;
          entry.assignedTotal = 0;
          entry.assignedEndNo = null;
        }
      });
    }
    this.processSelectedSpools();
  }

  updateSelection(box: any, entry: any) {
    const demandObj = this.selectedOfficeSupplierApplication().DemandDataObject;
    const index = demandObj.findIndex((item: any) => String(item.id) === String(box.ealTypeId));
    if (index === -1) return;

    if (entry.selected) {
      const selectedEntries = box.Entries.filter((e: any) => e.selected).sort((a: any, b: any) => Number(a.StartNo) - Number(b.StartNo));

      if (selectedEntries.length > 1) {
        const prev = selectedEntries[selectedEntries.length - 2];
        const current = selectedEntries[selectedEntries.length - 1];
        if (Number(current.StartNo) !== Number(prev.EndNo) + 1) {
          this.toastService.show('You must select spools physically in sequence.', { class: 'danger' });
          setTimeout(() => { entry.selected = false; this.cdr.detectChanges(); });
          return;
        }
      }

      let remainingQty = Number(demandObj[index]['qty']) - Number(demandObj[index]['assignedQuantity']);

      if (remainingQty <= 0) {
        this.toastService.show('Applied quantity is already fulfilled.', { class: 'danger' });
        setTimeout(() => { entry.selected = false; this.cdr.detectChanges(); });
        return;
      }

      let qtyToTake = Math.min(Number(entry.total), remainingQty);

      entry.assignedTotal = qtyToTake;
      entry.assignedEndNo = String(Number(entry.StartNo) + qtyToTake - 1);

      demandObj[index]['assignedQuantity'] += qtyToTake;
    } else {
      let previouslyAssigned = entry.assignedTotal || entry.total;
      demandObj[index]['assignedQuantity'] = Math.max(0, demandObj[index]['assignedQuantity'] - previouslyAssigned);

      entry.assignedTotal = 0;
      entry.assignedEndNo = null;

      box.Entries.forEach((e: any) => {
        if (Number(e.StartNo) > Number(entry.StartNo)) {
          if (e.selected) {
            let eAssigned = e.assignedTotal || e.total;
            demandObj[index]['assignedQuantity'] = Math.max(0, demandObj[index]['assignedQuantity'] - eAssigned);
          }
          e.selected = false;
          e.assignedTotal = 0;
          e.assignedEndNo = null;
        }
      });
    }

    box.selected = box.Entries.every((e: any) => e.selected);
    this.processSelectedSpools();
  }

  processSelectedSpools() {
    let selected = this.stockData.flatMap(spool => spool.Entries).filter(entry => entry.selected);
    selected.sort((a, b) => Number(a.StartNo) - Number(b.StartNo));

    let mergedRanges: any[] = [];
    let currentRange: any = null;

    for (let spool of selected) {
      let actualEnd = spool.assignedEndNo ? spool.assignedEndNo : spool.EndNo;

      if (!currentRange) {
        currentRange = { ealTypeId: spool.ealTypeId, boxId: spool.boxId, spoolId: spool.spoolId, start: spool.StartNo, end: actualEnd };
      } else {
        if (Number(spool.StartNo) === Number(currentRange.end) + 1) {
          currentRange.end = actualEnd;
        } else {
          mergedRanges.push(currentRange);
          currentRange = { ealTypeId: spool.ealTypeId, boxId: spool.boxId, spoolId: spool.spoolId, start: spool.StartNo, end: actualEnd };
        }
      }
    }
    if (currentRange) mergedRanges.push(currentRange);

    let demandObj = this.selectedOfficeSupplierApplication()?.DemandDataObject;
    if (demandObj) {
      this.selectedOfficeSupplierApplication().DemandDataObject = demandObj.map((demand: any) => ({
        ...demand,
        numbering: mergedRanges.filter(spool => String(spool.ealTypeId) === String(demand.id)),
        spoolList: selected.filter(act => act.selected && String(act.ealTypeId) === String(demand.id))
      }));
      this.cdr.detectChanges();
    }
  }

  getStockQuantityForAssignment() {
    const currentDate = new Date();
    let year = currentDate.getFullYear();
    if (currentDate.getMonth() < 3) year--;
    this.filters.financialYear = `${year}-${year + 1}` as any;

    if (!this.isAssignConfirmation) {
      const payload = Object.fromEntries(Object.entries(this.filters).filter(([_, v]) => v != null));
      this.stockService.getStockQuantityForAssignment(payload).subscribe({
        next: (response: any) => {
          this.stockData = response.Data || [];
          this.stockData.forEach(box => {
            box.ealTypeId = box.Entries[0]?.ealTypeId;
            box.selected = box.selected ?? false;
            box.Entries.forEach((e: any) => {
              e.selected = e.selected ?? false;
              e.assignedTotal = e.assignedTotal ?? 0;
              e.assignedEndNo = e.assignedEndNo ?? null;
            });
          });
          this.tempDemandObj = JSON.parse(JSON.stringify(this.selectedOfficeSupplierApplication().DemandDataObject));
        },
        error: () => this.toastService.show('Failed loading available inventory stocks.', { class: 'danger' })
      });
    }
  }

  async confirmModalAction(action: string) {
    if (action === 'wf-accept' || action === 'wf-final' || action === 'wf-reject' || action === 'wf-query') {
      this.executeWorkflowAction(action);
      return;
    }
    if (action === 'wf-generate') {
      this.executeGeneratePermit();
      return;
    }
    if (this.workflowMode) {
      this.toastService.show('Under the approval workflow use the workflow buttons on this page.', { class: 'danger' });
      return;
    }
    this.globalStatus = action.toLowerCase();
    const payload: any = {
      ActionType: this.globalStatus,
      AppId: this.selectedOfficeSupplierApplication().AppId.toString(),
      UserId: this.selectedOfficeSupplierApplication().UserId.toString(),
      FinancialYear: this.selectedOfficeSupplierApplication().FinancialYear,
      EALChallanFLs: this.selectedOfficeSupplierApplication().EALChallanFLs || [],
      EALPurchaseOrderFLs: this.selectedOfficeSupplierApplication().EALPurchaseOrderFLs || [],
      ValidityOfPermit: '8 Hours'
    };

    if (this.globalStatus === 'approved') {
      payload.DemandObj = this.selectedOfficeSupplierApplication().DemandDataObject.map((d: any) => ({
        id: d.id, type: d.type, qty: d.qty,
        assignedQuantity: (d.numbering || []).reduce((s: any, n: any) => s + (Number(n.end) - Number(n.start) + 1), 0),
        numbering: (d.numbering || []).map((n: any) => ({ BoxNo: n.BoxNo ?? '', start: String(n.start), end: String(n.end), spoolId: n.spoolId ?? 0 })),
        spoolList: (d.spoolList || []).map((s: any) => ({ BoxId: s.BoxNo ?? s.BoxId ?? '', SpoolId: s.spoolId ?? s.SpoolId ?? 0 }))
      }));

      if (!this.validateLabelAssignmentVolume()) return;
    }
    this.updateApplication(payload);
  }

  updateApplication(payload: any) {
    const finalPayload = {
      ActionType: String(payload.ActionType || "approved"),
      AppId: String(payload.AppId || ""),
      Remark: this.remarks?.trim() || "",
      UserId: Number(payload.UserId || 0),
      FinancialYear: String(payload.FinancialYear || ""),
      SignerName: String(payload.SignerName || "")
    };

    this.Officeservice.updateOfficeApplication(finalPayload).subscribe({
      next: () => {
        this.toastService.show('Transaction lifecycle updated successfully.', { class: 'success' });
        this.router.navigate(['/officeapplication']);
        this.cancelModalAction(this.globalStatus);
      },
      error: (err) => {
        console.error('API Update Error:', err);
        this.toastService.show(err.error?.message || 'Server API update transaction validation error occurred.', { class: 'danger' });
      }
    });
  }

  onSignAndIssuePermit(): void {
    if (!this.canShowDigitalSign()) {
      this.toastService.show('Digital signing is available only at the final workflow level.', { class: 'danger' });
      return;
    }
    this.openAdobeSignModal();
  }

  openAdobeSignModal(): void {
    if (!this.canShowDigitalSign()) {
      this.toastService.show('Digital signing is available only at the final workflow level.', { class: 'danger' });
      return;
    }
    const now = new Date();
    this.currentSignDate = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')} ${now.toTimeString().split(' ')[0]}`;

    this.availableCertificates = [];
    this.currentSigner = null;
    this.signerName = '';

    this.pdfSignService.getAvailableCertificates().subscribe({
      next: (certs: any[]) => {
        if (certs && certs.length > 0) {
          this.availableCertificates = certs.map(c => ({
            name: c.name || c.Name,
            issuer: c.issuer || c.Issuer,
            validTo: c.validTo || c.ValidTo,
            email: c.email || c.Email,
            fileName: c.fileName || c.FileName,
            serialNumber: c.serialNumber || c.SerialNumber
          }));

          this.selectedCertificateIndex = 0;
          this.currentSigner = this.availableCertificates[0];
          this.signerName = this.currentSigner.name || this.currentSigner.Name;
        } else {
          this.toastService.show('No digital certificates returned from the live API.', { class: 'danger' });
        }

        const modalEl = document.getElementById('adobeSignModal');
        if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        console.error('Certificate fetch error:', err);
        this.toastService.show('Failed to load certificates from the server.', { class: 'danger' });

        const modalEl = document.getElementById('adobeSignModal');
        if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
        this.cdr.detectChanges();
      }
    });
  }

  onCertificateChange(): void {
    if (this.availableCertificates && this.availableCertificates[this.selectedCertificateIndex]) {
      const selected = this.availableCertificates[this.selectedCertificateIndex];
      this.currentSigner = selected;
      this.signerName = selected.name || selected.Name || '';
      this.cdr.detectChanges();
    }
  }

  closeAdobeSignModal(): void {
    const modalEl = document.getElementById('adobeSignModal');
    if (modalEl) {
      const instance = bootstrap.Modal.getInstance(modalEl);
      if (instance) instance.hide();
      document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
    }
  }

  executeDigitalSign(): void {
    if (!this.canShowDigitalSign()) {
      this.toastService.show('Digital signing is available only at the final workflow level.', { class: 'danger' });
      return;
    }
    const app = this.selectedOfficeSupplierApplication();
    if (!app || !app.AppId) {
      this.toastService.show('Application data missing!', { class: 'danger' });
      return;
    }

    const selectedSignerName = this.currentSigner?.name || this.currentSigner?.Name || this.signerName;
    const dynamicSerial = this.currentSigner?.serialNumber || this.currentSigner?.SerialNumber || '';

    if (!selectedSignerName || !dynamicSerial) {
      this.toastService.show('Please select a valid live DSC Token certificate!', { class: 'danger' });
      return;
    }

    this.isSigning = true;

    this.pdfSignService.verifyTokenPin(dynamicSerial).subscribe({
      next: () => {
        this.toastService.show('PIN verified via token! Signing permit...', { class: 'info' });

        app.SignerName = selectedSignerName;

        try {
          const docDefinition: any = this.buildFullApplicationDocDefinition(app);
          const pdfDocGenerator = pdfMake.createPdf(docDefinition);

          pdfDocGenerator.getBlob((pdfBlob: Blob) => {
            if (!pdfBlob || pdfBlob.size === 0) {
              this.isSigning = false;
              this.toastService.show('PDF generate error occurred.', { class: 'danger' });
              return;
            }

            const fileName = `Application_${app.EalApplicationNo || app.AppId}.pdf`;
            const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

            const metadata = {
              appId: Number(app.AppId),
              finYear: String(app.FinancialYear || ''),
              aplNo: String(app.EalApplicationNo || ''),
              permitNo: String(app.IssuePermitNo || ''),
              district: String(this.displayDistrictName() || ''),
              companyName: String(app.Company_name || ''),
              userId: Number(app.UserId || 0)
            };

            this.pdfSignService.signPdf(pdfFile, selectedSignerName, dynamicSerial, metadata).subscribe({
              next: (signedBlob: Blob) => {
                this.isSigning = false;
                this.closeAdobeSignModal();

                if (this.workflowMode) {
                  // Digital Sign recorded by the API → generate the permit straight away (one button).
                  if (this.autoGenerateAfterSign) {
                    this.autoGenerateAfterSign = false;
                    this.toastService.show('Document digitally signed. Generating permit…', { class: 'info' });
                    this.executeGeneratePermit();
                    return;
                  }
                  this.fileViewer.openBlob(signedBlob, 'Signed Document', { type: 'application/pdf' });
                  this.toastService.show('Document digitally signed. You can now generate the permit.', { class: 'success' });
                  this.loadWorkflow();
                  return;
                }

                this.fileViewer.openBlob(signedBlob, 'Signed Permit', { type: 'application/pdf', print: true });

                this.toastService.show('Permit successfully signed and saved to database!', { class: 'success' });
                setTimeout(() => {
                  this.router.navigate(['/officeapplication']);
                }, 2500);
              },
              error: (err: any) => {
                this.isSigning = false;
                this.toastService.show(err.error?.message || 'Digital signing fail!', { class: 'danger' });
              }
            });
          });
        } catch (e) {
          this.isSigning = false;
          this.toastService.show('PDF generate kora jayni.', { class: 'danger' });
        }
      },
      error: (err: any) => {
        this.isSigning = false;
        this.toastService.show(err.error?.message || 'Hardware token PIN verification cancel incorrect .', { class: 'danger' });
      }
    });
  }

  private buildFullApplicationDocDefinition(data: any): any {
    const formattedDate = this.datePipe.transform(data.CreateDate || new Date(), 'dd-MM-yyyy') || '';
    const permitNumber = data.IssuePermitNo || data.Issue_Permit_No || data.PermitNo
      || 'Assigned on permit generation';

    const poRows: any[] = [
      [
        { text: 'PO Date', bold: true, style: 'tableHeader' },
        { text: 'PO Number', bold: true, style: 'tableHeader' },
        { text: 'Quantity', bold: true, style: 'tableHeader' },
        { text: 'Remaining Qty', bold: true, style: 'tableHeader' },
        { text: 'Valid Upto', bold: true, style: 'tableHeader' },
        { text: 'Status', bold: true, style: 'tableHeader' },
      ]
    ];

    const poSource = (this.filteredPurchaseOrders && this.filteredPurchaseOrders.length > 0)
      ? this.filteredPurchaseOrders
      : (data.filteredPurchaseOrders || data.PurchaseOrders || []);

    if (poSource.length > 0) {
      poSource.forEach((po: any) => {
        poRows.push([
          { text: this.pdfDate(po.PODate || po.PurchaseOrderDate || po.CreatedAt), style: 'smallText' },
          { text: po.PurchaseOrderNo || po.PurchaseOrderNumber || '-', bold: true, style: 'smallText' },
          { text: this.pdfNum(po.TotalQty ?? po.Quantity), style: 'smallText' },
          { text: this.pdfNum(po.RemainingQty), style: 'smallText' },
          { text: this.pdfDate(po.ValidUpto), style: 'smallText' },
          { text: po.Status || '-', style: 'smallText' },
        ]);
      });
    } else {
      poRows.push([{ text: 'No purchase order details found.', colSpan: 6, alignment: 'center', style: 'smallText' }, {}, {}, {}, {}, {}]);
    }

    const challanRows: any[] = [
      [
        { text: 'Challan Date', bold: true, style: 'tableHeader' },
        { text: 'Challan Number', bold: true, style: 'tableHeader' },
        { text: 'Amount', bold: true, style: 'tableHeader' },
        { text: 'Remaining Amount', bold: true, style: 'tableHeader' },
        { text: 'Status', bold: true, style: 'tableHeader' },
      ]
    ];

    const chSource = (this.filteredChallans && this.filteredChallans.length > 0)
      ? this.filteredChallans
      : (data.filteredChallans || data.Challans || []);

    if (chSource.length > 0) {
      chSource.forEach((ch: any) => {
        challanRows.push([
          { text: this.pdfDate(ch.ChallanDate || ch.CreatedAt), style: 'smallText' },
          { text: ch.ChallanNo || ch.ChallanNumber || '-', bold: true, style: 'smallText' },
          { text: this.pdfRs(ch.ChallanAmount ?? ch.Amount), style: 'smallText' },
          { text: this.pdfRs(ch.RemainingAmount), style: 'smallText' },
          { text: ch.Status || '-', style: 'smallText' },
        ]);
      });
    } else {
      challanRows.push([{ text: 'No challan details found.', colSpan: 5, alignment: 'center', style: 'smallText' }, {}, {}, {}, {}]);
    }

    const demandRows: any[] = [
      [
        { text: 'Liquor Type', bold: true, style: 'tableHeader' },
        { text: 'Applied Qty', bold: true, style: 'tableHeader' },
        { text: 'Assigned Qty', bold: true, style: 'tableHeader' },
        { text: 'Start No - End No Ranges', bold: true, style: 'tableHeader' },
      ]
    ];

    const demandList = (data.DemandDataObject && data.DemandDataObject.length > 0)
      ? data.DemandDataObject
      : (this.selectedOfficeSupplierApplication()?.DemandDataObject || []);

    if (demandList.length > 0) {
      demandList.forEach((d: any) => {
        demandRows.push([
          { text: d.type || '-', bold: true, style: 'smallText' },
          { text: this.pdfNum(d.qty), style: 'smallText' },
          { text: this.pdfNum(d.assignedQuantity || 0), bold: true, style: 'smallText' },
          { text: d.rangeDisplay_text || '-', bold: true, style: 'smallText', color: '#198754' },
        ]);
      });
    }

    return {
      pageSize: 'A4',
      // bottom margin keeps the content clear of the signatory block + digital-sign stamp
      pageMargins: [20, 15, 20, 150],
      content: [
        { text: 'CHHATTISGARH STATE EXCISE DEPARTMENT', style: 'mainHeader', alignment: 'center' },
        { text: 'Excise Adhesive Labels Application & Verification Summary', style: 'subHeader', alignment: 'center', margin: [0, 2, 0, 6] },

        {
          table: {
            widths: ['33%', '34%', '33%'],
            body: [
              [
                { text: `Application No: ${data.EalApplicationNo || '-'}`, bold: true, fontSize: 9 },
                { text: `Permit No: ${permitNumber}`, bold: true, fontSize: 9, alignment: 'center', color: '#d9534f' },
                { text: `Date: ${formattedDate}`, bold: true, fontSize: 9, alignment: 'right' }
              ]
            ]
          },
          layout: {
            hLineWidth: () => 1,
            vLineWidth: () => 1,
            hLineColor: () => '#b6d4fe',
            vLineColor: () => '#b6d4fe',
            fillColor: () => '#f8fafd'
          },
          margin: [0, 0, 0, 6]
        },

        {
          table: {
            widths: ['*'],
            body: [
              [
                {
                  stack: [
                    { text: 'Company Details', style: 'boxTitle' },
                    {
                      table: {
                        widths: ['22%', '2%', '76%'],
                        body: [
                          [{ text: 'Name', bold: true, style: 'smallText' }, { text: ':' }, { text: `${data.Company_name || '-'}`, style: 'smallText' }],
                          [{ text: 'Address', bold: true, style: 'smallText' }, { text: ':' }, { text: `${data.Address || '-'}`, style: 'smallText' }],
                          [{ text: 'District / State', bold: true, style: 'smallText' }, { text: ':' }, { text: `${this.displayDistrictName()} | ${data.State || '-'}`, style: 'smallText' }],
                          [{ text: 'Pin / Transport / Route', bold: true, style: 'smallText' }, { text: ':' }, { text: `${data.Pin || '-'} | Transport: ${data.ModeOfTransport || '-'} | Route: ${data.Route || '-'}`, style: 'smallText' }]
                        ]
                      },
                      layout: 'noBorders',
                      margin: [0, 2, 0, 0]
                    }
                  ]
                }
              ]
            ]
          },
          layout: {
            hLineWidth: () => 1,
            vLineWidth: () => 1,
            hLineColor: () => '#dee2e6',
            vLineColor: () => '#dee2e6',
            fillColor: () => '#ffffff'
          },
          margin: [0, 0, 0, 5]
        },

        {
          table: {
            widths: ['*'],
            body: [
              [
                {
                  stack: [
                    { text: 'Authorised Person', style: 'boxTitle' },
                    {
                      table: {
                        widths: ['22%', '2%', '76%'],
                        body: [
                          [{ text: 'Name', bold: true, style: 'smallText' }, { text: ':' }, { text: `${data.AuthPersonName || '-'}`, style: 'smallText' }],
                          [{ text: 'Phone', bold: true, style: 'smallText' }, { text: ':' }, { text: `${data.AuthPersonPhone || '-'}`, style: 'smallText' }],
                          [{ text: 'Address', bold: true, style: 'smallText' }, { text: ':' }, { text: `${data.AuthPersonAdd || '-'}`, style: 'smallText' }]
                        ]
                      },
                      layout: 'noBorders',
                      margin: [0, 2, 0, 0]
                    }
                  ]
                }
              ]
            ]
          },
          layout: {
            hLineWidth: () => 1,
            vLineWidth: () => 1,
            hLineColor: () => '#dee2e6',
            vLineColor: () => '#dee2e6',
            fillColor: () => '#ffffff'
          },
          margin: [0, 0, 0, 6]
        },

        { text: 'Purchase Orders', style: 'sectionHeader' },
        {
          table: {
            widths: ['15%', '27%', '15%', '15%', '15%', '13%'],
            body: poRows
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#ced4da',
            vLineColor: () => '#ced4da'
          },
          margin: [0, 0, 0, 6]
        },

        { text: 'Challan Details', style: 'sectionHeader' },
        {
          table: {
            widths: ['18%', '28%', '20%', '20%', '14%'],
            body: challanRows
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#ced4da',
            vLineColor: () => '#ced4da'
          },
          margin: [0, 0, 0, 6]
        },

        { text: 'Demand Details & Mapped Ranges', style: 'sectionHeader' },
        {
          table: {
            widths: ['35%', '15%', '15%', '35%'],
            body: demandRows
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#ced4da',
            vLineColor: () => '#ced4da'
          },
          margin: [0, 0, 0, 6]
        },

        { text: 'Remarks', style: 'sectionHeader' },
        {
          table: {
            widths: ['*'],
            body: [
              [
                { text: this.pdfRemarks(data), style: 'smallText', margin: [4, 3, 4, 3] }
              ]
            ]
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            hLineColor: () => '#ced4da',
            vLineColor: () => '#ced4da',
            fillColor: () => '#fafafa'
          },
          margin: [0, 0, 0, 8]
        }
      ],

      // Signatory block right ABOVE the digital-sign stamp, which the API draws at the bottom-right of the
      // last page (PdfSignerService: text at x 346, starting 97 pt from the bottom).
      // It is drawn in the bottom margin (footer) of the LAST page, so it never pushes the permit onto a
      // second page (an absolutePosition below the content area did) and always lands on the stamp's page.
      footer: (currentPage: number, pageCount: number) => currentPage !== pageCount ? null : {
        margin: [346, 150 - 97 - 44, 20, 0],   // footer box starts 150 pt from the bottom; stamp text starts 97 pt from the bottom
        stack: [
          { text: 'Authorised Signatory', bold: true, fontSize: 9.5 },
          { text: 'Office of The Excise Commissioner', bold: true, fontSize: 8.5 },
          { text: 'Chhattisgarh, Sector 19, Nava Raipur', bold: true, fontSize: 8.5 }
        ]
      },

      styles: {
        mainHeader: { fontSize: 12, bold: true },
        subHeader: { fontSize: 8.5, bold: true, color: '#333' },
        boxTitle: { fontSize: 8.5, bold: true, color: '#0d6efd', margin: [0, 0, 0, 1] },
        sectionHeader: { fontSize: 8.5, bold: true, color: '#0d6efd', margin: [0, 2, 0, 2] },
        tableHeader: { fontSize: 7.5, bold: true, fillColor: '#cfe2ff', alignment: 'center' },
        smallText: { fontSize: 7.5 }
      },
    };
  }

  // ---- PDF helpers: show the real value or '-', never a made-up one
  private pdfDate(v: any): string { return (v && this.datePipe.transform(v, 'dd/MM/yyyy')) || '-'; }
  private pdfNum(v: any): string { return v === null || v === undefined || v === '' || isNaN(Number(v)) ? '-' : Number(v).toLocaleString('en-IN'); }
  private pdfRs(v: any): string { const n = this.pdfNum(v); return n === '-' ? '-' : `Rs. ${n}`; }
  /** Remarks of the approving officers (latest first), else what the application carries, else '-'. */
  private pdfRemarks(data: any): string {
    const fromHistory = this.wfRemarkHistory.map((h: any) => (h?.Remarks || '').trim()).filter(Boolean);
    if (fromHistory.length) return fromHistory.slice(-3).join(' | ');
    return data.AdminRemarks || data.Remarks || '-';
  }

  createDocumentFormGroup(doc: any): FormGroup { return this.fb.group({}); }
  test() { }
}