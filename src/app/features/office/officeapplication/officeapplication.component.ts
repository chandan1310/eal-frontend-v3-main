import { inject as injectFv } from '@angular/core';
import { GatePassService } from '../services/gate-pass.service';
import { FileViewerService } from '../../../shared/services/file-viewer.service';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { OfficeService } from '../services/office.service';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ToastService } from '../../../core/services/toast.service';
import { StockService } from '../../stock/services/stock.service';
import { PdfSignService } from '../../../core/services/pdf-sign.service';
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import { NumberToWordsPipe } from '../../../shared/pipes/number-to-words.pipe';
import { ApplicationformService } from '../../application/services/applicationform.service';
import { ApprovalWorkflowService, WORKFLOW_TAB_LABELS, WorkflowContext, WorkflowLevelInfo, WorkflowQueueItem, WorkflowTab } from '../../approval/services/approval-workflow.service';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

(pdfMake as any).vfs = pdfFonts.pdfMake ? pdfFonts.pdfMake.vfs : (pdfFonts as any).vfs;

declare var bootstrap: any;

@Component({
  selector: 'app-officeapplication',
  standalone: true,
  imports: [SidebarComponent, CommonModule, FormsModule],
  templateUrl: './officeapplication.component.html',
  styleUrl: './officeapplication.component.css',
  providers: [DatePipe, NumberToWordsPipe]
})
export class OfficeapplicationComponent implements OnInit {
  /** Images / PDFs open inside the app (no new tab, no URL shown). */
  private fileViewer = injectFv(FileViewerService);
  /** Gate Pass (issued by the gate keeper with the receiving OTP): preview / print / PDF. */
  private gatePass = injectFv(GatePassService);
  openGatePass(app: any, mode: 'preview' | 'print' | 'download'): void {
    this.gatePass.open(Number(app.AppId ?? app.appId ?? app.Id), mode);
  }
  /** Permit Received: Permit + Gate Pass together in one PDF. */
  openPermitWithGatePass(app: any, mode: 'preview' | 'print' | 'download'): void {
    this.gatePass.openWithPermit(Number(app.AppId ?? app.appId ?? app.Id), mode);
  }
  financialYears: string[] = [];
  currentFinancialYear: string = '';
  allMonths: any[] = [];
  stockEntryData: any[] = [];
  applications: any[] = [];
  selectedApplication: any = {};
  signingAppId: number | null = null;
  isSigning: boolean = false;
  pageSize: number = 2;
  totalPages: number[] = [];
  selectedAppForOtp: any = null;
  enteredReceivingOtp: string = '';
  districtLookup: { [key: number]: string } = {};

  filters: any = {
    FinancialYear: null,
    Month: null,
    DateFrom: null,
    DateTo: null,
    userType: 'ALL',
    EALType: null,
    Search: null,
    Status: 1
  };

  availableLiquorQuantity: any = {
    'SPIRIT': 0,
    'MALT': 0,
    'PLAIN': 0,
    'MASALA': 0,
    'HOTEL/BAR': 0
  };

  ealTypes: any[] = [];
  allStatus: any[] = [];
  loader: boolean = false;

  private static readonly TYPE_OPTIONS = [
    { id: 'ALL', name: 'All' },
    { id: 'FL', name: 'Foreign Liquor' },
    { id: 'CL', name: 'Country Liquor' },
    { id: 'HB', name: 'Hotel / Bar' },
    { id: 'District', name: 'District demand' }
  ];

  /** Hotel/Bar level → only Hotel / Bar; FL/CL level → All, FL, CL (HB applications have their own workflow). */
  get userTypeList(): { id: string; name: string }[] {
    if (!this.workflowEnabled || !this.activeLevel?.WorkflowKey) return OfficeapplicationComponent.TYPE_OPTIONS;
    return this.activeLevel.WorkflowKey === 'HB'
      ? OfficeapplicationComponent.TYPE_OPTIONS.filter(o => o.id === 'HB')
      : OfficeapplicationComponent.TYPE_OPTIONS.filter(o => o.id !== 'HB');
  }

  /** Keeps the Liquor Type filter inside the active level's workflow. */
  private fitUserTypeToLevel(): void {
    const ids = this.userTypeList.map(o => o.id);
    if (!ids.includes(this.filters.userType)) {
      this.filters.userType = ids.includes('ALL') ? 'ALL' : ids[0];
      this.selectedUserType = this.filters.userType;
    }
  }

  /** Officer works in both workflows (FL/CL and Hotel/Bar) – show the workflow name on the level buttons. */
  get hasBothWorkflows(): boolean {
    return new Set(this.myLevels.map(l => l.WorkflowKey || 'FLCL')).size > 1;
  }

  /** Liquor types fetched one by one when "All" is selected (the Applications API takes one type per call). */
  private static readonly ALL_TYPES = ['FL', 'CL', 'HB', 'District'];

  /** Applications for the current filters; "All" = FL + CL + HB merged. A type the user may not list just adds nothing. */
  private loadApplications(payload: any) {
    if (String(payload?.userType || '').toUpperCase() !== 'ALL') {
      return this.Officeservice.getAllApplications(payload);
    }
    return forkJoin(OfficeapplicationComponent.ALL_TYPES.map(t =>
      this.Officeservice.getAllApplications({ ...payload, userType: t }).pipe(
        map((r: any) => Array.isArray(r) ? r : []),
        catchError(() => of([] as any[]))
      ))).pipe(map(lists => ([] as any[]).concat(...lists)));
  }

  /** Name of an application's liquor type for the "All" view. */
  liquorTypeName(app: any): string {
    const t = String(app?.UserType || '').trim().toUpperCase();
    return t === 'FL' ? 'Foreign Liquor' : t === 'CL' ? 'Country Liquor' : t === 'HB' ? 'Hotel / Bar' : t === 'DISTRICT' ? 'District demand' : (t || '-');
  }

  /** Applied labels of one application as text, e.g. "Spirit 1000, Malt 200" (used in the "All" view). */
  appliedLabelsText(app: any): string {
    const g = app?.groupedData || {};
    const parts: string[] = [];
    const add = (label: string, v: any) => { const n = Number(v || 0); if (n > 0) parts.push(`${label} ${n}`); };
    add('Spirit', g.req_fl_spirit_qty); add('Malt', g.req_fl_malt_qty);
    add('Plain', g.req_cl_plain_qty); add('Masala', g.req_cl_masala_qty); add('Hotel/Bar', g.req_hotel_bar_qty);
    return parts.length ? parts.join(', ') : '0';
  }
  selectedUserType = this.filters.userType;

  // ==================== APPROVAL WORKFLOW CONFIGURATION ====================
  readonly tabLabels = WORKFLOW_TAB_LABELS;
  workflowEnabled = false;
  wfContext: WorkflowContext | null = null;
  myLevels: WorkflowLevelInfo[] = [];
  activeLevelId: number | null = null;
  activeTab: WorkflowTab = 'Pending';
  previousLevelName: string | null = null;
  private readonly lastViewStorageKey = 'wf_last_view';

  constructor(
    private stockService: StockService,
    private toastService: ToastService,
    private Officeservice: OfficeService,
    private route: Router,
    private applicationFormService: ApplicationformService,
    private datePipe: DatePipe,
    private numberToWordsPipe: NumberToWordsPipe,
    private pdfSignService: PdfSignService,
    private cdr: ChangeDetectorRef,
    private approvalWorkflowService: ApprovalWorkflowService
  ) { }

  ngOnInit(): void {
    this.loadDistrictMasterLookup();
    this.loadStatusMasters();
    this.loadEalTypes();
    this.fillFinancialYears();
    this.loadAllMonths();
    this.loadLiquorQuantity();
    this.initWorkflow();
  }

  private initWorkflow(): void {
    this.approvalWorkflowService.getMyContext(true).subscribe({
      next: (ctx) => {
        this.wfContext = ctx;
        this.workflowEnabled = !!ctx?.WorkflowEnabled;

        if (!this.workflowEnabled) {
          this.fetchAllApplications(1);
          return;
        }

        // The API decides which levels the logged-in user may act at (IsMine) – no client-side role matching.
        this.myLevels = (ctx.Levels || [])
          .filter(l => l.IsMine)
          .sort((a, b) => a.Position - b.Position);

        if (this.myLevels.length === 0) {
          this.applications = [];
          this.loader = false;
          this.cdr.detectChanges();
          return;
        }

        const last = this.readLastView();
        const restored = last ? this.myLevels.find(l => l.LevelId === last.levelId) : undefined;
        // Opened from a Home chip: show that liquor type once (normal visits start with All)
        if (last?.userType && this.userTypeList.some(u => u.id === last.userType)) {
          this.filters.userType = last.userType;
          this.selectedUserType = last.userType;
        }
        const chosenLevel = restored || this.myLevels[0];
        this.activeLevelId = chosenLevel.LevelId;
        this.fitUserTypeToLevel();
        this.activeTab = restored && this.tabsForLevel(chosenLevel).includes(last!.tab) ? last!.tab : 'Pending';
        this.fetchWorkflowApplications();
      },
      error: () => {
        this.workflowEnabled = false;
        this.fetchAllApplications(1);
      }
    });
  }

  faSaving = false;

  /** Final approval with me (true) or with the last level (false) – officer of the level before the last one. */
  setFinalAuthority(enabled: boolean): void {
    const lvl = this.activeLevel;
    if (!lvl || this.faSaving || !!lvl.CanFinalApprove === enabled) return;
    this.faSaving = true;
    this.approvalWorkflowService.setMyFinalAuthority(lvl.LevelId, enabled).subscribe({
      next: (res: any) => {
        this.faSaving = false;
        this.toastService.show(res?.message || 'Final authority updated.', { class: 'success' });
        this.saveLastView();
        this.approvalWorkflowService.clearContext();
        this.initWorkflow();
      },
      error: (err) => {
        this.faSaving = false;
        this.toastService.show(err?.error?.message || 'Could not change final authority.', { class: 'danger' });
        this.cdr.detectChanges();
      }
    });
  }

  /** All active levels of the workflow, in order (for the approval chain above the tabs). */
  get chainLevels(): WorkflowLevelInfo[] {
    const key = this.activeLevel?.WorkflowKey;
    return [...(this.wfContext?.Levels || [])]
      .filter(l => !key || (l.WorkflowKey || 'FLCL') === key)   // only the chain of the active level's workflow
      .sort((a, b) => a.Position - b.Position);
  }

  // ------------------------------------------------------------------ revert final work one level down
  revertAppId: number | null = null;
  revertRemarks = '';
  revertBusy = false;

  /** This level can do the final work (last level, switch ON, or levels that can get it by Revert). */
  get holdsFinal(): boolean {
    const l = this.activeLevel;
    return !!l && (!!l.IsFinal || !!l.HasFinalPower || !!l.CanReceiveFinal);
  }

  /** Levels below me that I (Commissioner / Addl. Commissioner) can give the final access to – nearest first. */
  get lowerFinalLevels(): WorkflowLevelInfo[] {
    const l = this.activeLevel;
    if (!this.workflowEnabled || !l || !(l.IsFinal || l.HasFinalPower)) return [];
    return this.chainLevels.filter(x => !!x.CanReceiveFinal && x.Position < l.Position).sort((a, b) => b.Position - a.Position);
  }

  giveFinal(target: WorkflowLevelInfo, enabled: boolean): void {
    const l = this.activeLevel;
    if (!l || this.faSaving) return;
    this.faSaving = true;
    this.approvalWorkflowService.giveFinal(l.LevelId, target.LevelId, enabled).subscribe({
      next: (res: any) => {
        this.faSaving = false;
        this.toastService.show(res?.message || 'Updated.', { class: 'success' });
        this.saveLastView();
        this.approvalWorkflowService.clearContext();
        this.initWorkflow();
      },
      error: (err) => {
        this.faSaving = false;
        this.toastService.show(err?.error?.message || 'Could not change the access.', { class: 'danger' });
        this.approvalWorkflowService.clearContext();
        this.initWorkflow();
      }
    });
  }

  /** One level down: Commissioner → Addl. Commissioner → DEO → ADO (never Section / Distilleries Office). */
  get revertTarget(): WorkflowLevelInfo | undefined {
    const l = this.activeLevel;
    if (!l) return undefined;
    return this.chainLevels.find(x => x.Position === l.Position - 1 && !!x.CanReceiveFinal);
  }

  /** Revert button: Pending (level has final power, or got it by revert) and Permit tab (before Digital Sign). */
  canRevert(app: any): boolean {
    const l = this.activeLevel;
    if (!this.workflowEnabled || !l || !this.revertTarget) return false;
    if (this.activeTab === 'FinalApproved') return !(app?.Workflow?.IsDscSigned || app?.IsDscSigned === true);
    if (this.activeTab === 'Pending') return !app?.Workflow?.HasQuery && (!!l.IsFinal || !!l.HasFinalPower || !!app?.Workflow?.FinalGivenByLevel);
    return false;
  }

  openRevert(app: any): void {
    this.revertAppId = Number(app.AppId);
    this.revertRemarks = '';
  }

  doRevert(app: any): void {
    const l = this.activeLevel, t = this.revertTarget;
    if (!l || !t || !this.revertRemarks?.trim()) return;
    this.revertBusy = true;
    this.approvalWorkflowService.delegateFinal({
      AppId: Number(app.AppId), LevelId: l.LevelId, TargetLevelId: t.LevelId, Remarks: this.revertRemarks.trim()
    }).subscribe({
      next: (res: any) => {
        this.revertBusy = false;
        this.revertAppId = null;
        this.toastService.show(res?.message || `Reverted to ${t.LevelName}.`, { class: 'success' });
        this.refreshList();
      },
      error: (err) => {
        this.revertBusy = false;
        this.toastService.show(err?.error?.message || 'Unable to revert.', { class: 'danger' });
      }
    });
  }

  get activeLevel(): WorkflowLevelInfo | undefined {
    return this.myLevels.find(l => l.LevelId === this.activeLevelId) || this.myLevels[0];
  }

  /** Tabs come from the API (derived from the level's position: first / middle / final). */
  tabsForLevel(level: WorkflowLevelInfo | undefined = this.activeLevel): WorkflowTab[] {
    if (!level) return ['Pending', 'Others'];
    // no "Forwarded" tab any more – what this level sent on is in "Pending at Other Levels"
    if (Array.isArray(level.Tabs) && level.Tabs.length) return level.Tabs.filter(t => t !== 'Approved' || level.IsFinal);
    return level.IsFinal ? ['Pending', 'Others', 'FinalApproved', 'PermitDsc', 'Issued', 'Completed', 'Rejected', 'Queried'] : ['Pending', 'Others', 'Queried'];
  }

  /** Number of active levels in the approval workflow (for "Level 2 of 5"). */
  get totalLevels(): number {
    return (this.wfContext?.Levels || []).length || this.myLevels.length;
  }

  /** Final level "Approved" / "Permit Generate & Digital Sign" tabs: status tabs (final approval on / by + progress). */
  get isFinalPermitTab(): boolean {
    return this.workflowEnabled && (this.activeLevelIsFinal || !!this.activeLevel?.HasFinalPower || !!this.activeLevel?.CanReceiveFinal)
      && this.activeTab === 'FinalApproved';   // "Approved": Digital Sign + Generate Permit is done from here
  }

  /**
   * The level just before the last one (Additional Commissioner) APPROVES; the levels below it only forward.
   * Decided by position, not by name, so it keeps working if levels are renamed.
   */
  get activeLevelApproves(): boolean {
    const l = this.activeLevel, n = this.totalLevels;
    return !!l && n > 1 && Number(l.Position) === n - 1;
  }

  /** Tab caption for the selected level: "Forwarded" becomes "Approved" for the approving level. */
  tabLabel(tab: WorkflowTab): string {
    return this.tabLabels[tab];
  }

  get activeLevelIsFinal(): boolean {
    return this.activeLevel?.Responsibility === 'FINAL' || !!this.activeLevel?.IsFinal;
  }

  selectLevel(levelId: number): void {
    if (this.activeLevelId === levelId) return;
    this.activeLevelId = levelId;

    const targetLevel = this.myLevels.find(l => l.LevelId === levelId);
    const validTabs = this.tabsForLevel(targetLevel);

    if (!validTabs.includes(this.activeTab)) {
      this.activeTab = 'Pending';
    }
    this.fitUserTypeToLevel();

    this.fetchWorkflowApplications();
  }

  /** Permit Issued: the gate keeper verified the handover OTP – the EAL is on the way to the plant. */
  isGateDone(app: any): boolean {
    return String(app?.Workflow?.DeliveryStatus || app?.DeliveryStatus || '') === 'Completed';
  }

  receivingAppId: number | null = null;
  /** Distilleries Officer: EAL received at the plant → Permit Received. */
  receiveEal(app: any): void {
    const appId = Number(app?.AppId);
    if (!appId || this.receivingAppId) return;
    this.receivingAppId = appId;
    this.approvalWorkflowService.receiveEal({ AppId: appId }).subscribe({
      next: (res: any) => {
        this.receivingAppId = null;
        this.toastService.show(res?.message || 'EAL received – moved to Permit Received.', { class: 'success' });
        this.fetchWorkflowApplications();
      },
      error: (err: any) => {
        this.receivingAppId = null;
        this.toastService.show(err?.error?.message || 'Could not receive the EAL.', { class: 'danger' });
      }
    });
  }

  selectTab(tab: WorkflowTab): void {
    this.activeTab = tab;
    this.fetchWorkflowApplications();
  }

  refreshList(): void {
    if (this.workflowEnabled) this.fetchWorkflowApplications();
    else this.fetchAllApplications(this.filters.Status);
  }

  private legacyStatusForCurrentView(): number {
    switch (this.activeTab) {
      case 'FinalApproved': return 5;
      case 'PermitDsc': return 14;
      case 'Issued': return 14;
      case 'Completed': return 14;
      case 'Rejected': return 4;
      default: return 1;
    }
  }

  fetchWorkflowApplications(): void {
    if (!this.activeLevelId && this.myLevels.length > 0) {
      this.activeLevelId = this.myLevels[0].LevelId;
    }
    if (!this.activeLevelId) {
      this.applications = [];
      return;
    }
    this.loader = true;
    this.applications = [];
    this.selectedUserType = this.filters.userType;
    this.filters.Status = this.legacyStatusForCurrentView();
    this.saveLastView();

    const payload: any = Object.fromEntries(
      Object.entries(this.filters).filter(([key, value]) => value != null && key !== 'Status')
    );

    forkJoin({
      queue: this.approvalWorkflowService.getQueue(this.activeLevelId, this.activeTab).pipe(
        catchError(err => {
          if (err.status === 409) {
            sessionStorage.removeItem(this.lastViewStorageKey);
          }
          this.toastService.show(err?.error?.message || 'Unable to load level queue.', { class: 'danger' });
          return of({ Items: [] as WorkflowQueueItem[], PreviousLevelName: null } as any);
        })
      ),
      apps: this.loadApplications(payload).pipe(catchError(() => of([])))
    }).subscribe(({ queue, apps }) => {
      this.previousLevelName = queue?.PreviousLevelName || null;
      const queueItems = Array.isArray(queue?.Items) ? queue.Items : [];
      const fullList = this.groupDataByDetailId(Array.isArray(apps) ? apps : []);

      // Strict workflow rule: sirf current level ki queue wali applications hi show hongi
      this.applications = queueItems
        .map((qItem: WorkflowQueueItem) => {
          const fullApp = fullList.find(a => Number(a.AppId) === Number(qItem.AppId));
          return fullApp ? { ...fullApp, Workflow: qItem } : null;
        })
        .filter((item): item is any => item !== null);

      this.loader = false;
      this.cdr.detectChanges();
    });
  }

  workflowStatusBadge(app: any): { text: string; css: string } {
    const s = Number(app?.Status);
    const st = this.wfContext?.Statuses;
    if (st) {
      if (s === st.FinalApprovedStatusId || s === st.PermitGeneratedStatusId) {
        // Step 1 Digital Sign → Step 2 Generate Permit
        const signed = app?.Workflow?.DscCompleted ?? (app?.IsDscSigned === true || app?.IsDscSigned === 1);
        return signed
          ? { text: 'Step 2: Generate Permit pending', css: 'bg-info text-dark' }
          : { text: 'Step 1: Digital Sign pending', css: 'bg-warning text-dark' };
      }
      if (s === st.IssuedStatusId) return { text: 'Issued', css: 'bg-success' };
      if (s === st.RejectedStatusId) return { text: 'Rejected', css: 'bg-danger' };
    }
    // Still moving through the levels: "Pending at ADO (2/5)"; came back with a query: "Query – at Section"
    const levels = this.wfContext?.Levels || [];
    const entry = st?.EntryStatusIds?.includes(s);
    if (entry || app?.Workflow?.HasQuery) {
      const pos = Number(app?.Workflow?.CurrentPosition || 0);
      const lvl = levels.find(l => l.Position === pos) || (pos <= 0 ? levels.find(l => l.Position === 1) : undefined);
      const at = lvl?.LevelName || String(app?.Workflow?.CurrentStage || '').replace(/^Pending at\s*/i, '');
      const step = lvl ? ` (${lvl.Position}/${this.totalLevels})` : '';
      if (app?.Workflow?.HasQuery) return { text: `Query at ${at || 'previous level'}`, css: 'bg-danger' };
      if (at) return { text: `Pending at ${at}${step}`, css: 'bg-warning text-dark' };
    }
    const stage = app?.Workflow?.CurrentStage;
    return stage ? { text: stage, css: 'bg-secondary' } : { text: '-', css: 'bg-light text-dark' };
  }

  private miniCache = new WeakMap<any, { key: string; v: { steps: { label: string; text: string; icon: string; state: string }[]; caption: string; css: string } }>();

  /**
   * Small progress line for the Status column – same steps as the stepper on the application page:
   * 1 Section – 2 ADO – … – Digital Sign – Generate Permit – Issued.
   * state: done | current | query | rejected | todo
   */
  miniSteps(app: any) {
    const key = `${app?.Status}|${app?.Workflow?.CurrentPosition}|${app?.Workflow?.HasQuery}|${app?.Workflow?.DscCompleted}|${(this.wfContext?.Levels || []).length}`;
    const hit = this.miniCache.get(app);
    if (hit && hit.key === key) return hit.v;

    const levels = [...(this.wfContext?.Levels || [])].sort((a, b) => a.Position - b.Position);
    const st = this.wfContext?.Statuses;
    const s = Number(app?.Status);
    const steps = [
      ...levels.map(l => ({ label: l.LevelName, text: String(l.Position), icon: '', state: 'todo' })),
      { label: 'Digital Sign', text: '', icon: 'fa-certificate', state: 'todo' },
      { label: 'Generate Permit', text: '', icon: 'fa-file-text', state: 'todo' },
      { label: 'Issued', text: '', icon: 'fa-check', state: 'todo' }
    ];
    const n = levels.length;
    const mark = (upto: number, state = 'done') => { for (let i = 0; i < upto && i < steps.length; i++) steps[i].state = state; };
    let current = -1;
    let css = 'cap-now';

    if (st && s === st.IssuedStatusId) {
      mark(steps.length);
    } else if (st && (s === st.FinalApprovedStatusId || s === st.PermitGeneratedStatusId)) {
      const signed = app?.Workflow?.DscCompleted ?? (app?.IsDscSigned === true || app?.IsDscSigned === 1);
      mark(n + (signed ? 1 : 0));
      current = n + (signed ? 1 : 0);
    } else if (st && s === st.RejectedStatusId) {
      const pos = Math.min(Math.max(Number(app?.Workflow?.CurrentPosition || n), 1), n);
      mark(pos - 1);
      current = pos - 1; css = 'cap-bad';
      steps[current].state = 'rejected';
    } else {
      const pos = Math.min(Math.max(Number(app?.Workflow?.CurrentPosition || 1), 1), Math.max(n, 1));
      mark(pos - 1);
      current = pos - 1;
      if (app?.Workflow?.HasQuery) css = 'cap-bad';
    }
    if (current >= 0 && current < steps.length && steps[current].state === 'todo') {
      steps[current].state = app?.Workflow?.HasQuery ? 'query' : 'current';
    }

    const at = current >= 0 && current < steps.length ? steps[current].label : '';
    const caption = st && s === st.IssuedStatusId ? (app?.Workflow?.DeliveryStatus === 'Completed' ? 'Completed (OTP verified)' : 'Issued – OTP pending')
      : st && s === st.RejectedStatusId ? `Rejected at ${at}`
      : app?.Workflow?.HasQuery ? `Query at ${at}`
      : st && (s === st.FinalApprovedStatusId || s === st.PermitGeneratedStatusId) ? `${at} pending`
      : at ? `Pending at ${at}` : (app?.Workflow?.CurrentStage || '-');
    if (st && s === st.IssuedStatusId) css = 'cap-ok';

    const v = { steps, caption, css };
    this.miniCache.set(app, { key, v });
    return v;
  }

  private saveLastView(): void {
    try {
      sessionStorage.setItem(this.lastViewStorageKey, JSON.stringify({ levelId: this.activeLevelId, tab: this.activeTab }));
    } catch { }
  }

  private readLastView(): { levelId: number; tab: WorkflowTab; userType?: string | null } | null {
    try {
      const raw = sessionStorage.getItem(this.lastViewStorageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  loadDistrictMasterLookup(): void {
    this.stockService.getDistricts().subscribe({
      next: (data: any[]) => {
        if (data && data.length > 0) {
          data.forEach((dist: any) => {
            const id = dist.dist_Id || dist.dist_id || dist.Dist_Id;
            const name = dist.dist_Name || dist.dist_name || dist.Dist_Name;
            if (id && name) {
              this.districtLookup[Number(id)] = name;
            }
          });
        }
      },
      error: () => console.error('Failed loading district masters.')
    });
  }

  resolveDistrictName(app: any): string {
    if (!app) return '-';
    if (app.DistrictName || app.Dist_Name || app.districtName) {
      return app.DistrictName || app.Dist_Name || app.districtName;
    }
    if (app.District && isNaN(Number(app.District)) && String(app.District).trim() !== '') {
      return app.District;
    }
    const distId = Number(app.District);
    if (distId && this.districtLookup[distId]) {
      return this.districtLookup[distId];
    }
    const match = (app.Address || '').match(/District\s*-\s*([^,()]+)/i);
    return match ? match[1].trim() : (app.District || '-');
  }

  loadLiquorQuantity(): void {
    this.stockService.getAvailableLiquorQuantity().subscribe({
      next: (response: any) => {
        response.Data.forEach((item: any) => {
          const type = item.EalTypeName;
          if (this.availableLiquorQuantity.hasOwnProperty(type)) {
            this.availableLiquorQuantity[type] = item.AvailableQuantity;
          }
        });
      },
      error: (error) => console.error('Error fetching liquor quantities:', error)
    });
  }

  loadEalTypes(): void {
    this.stockService.ealtypes().subscribe({
      next: (eals) => this.ealTypes = eals,
      error: (error) => console.error('Error fetching ealtypes:', error)
    });
  }

  loadStatusMasters(): void {
    this.applicationFormService.getStatusMasters().subscribe({
      next: (response) => this.allStatus = response,
      error: (error) => console.error('Error fetching status masters:', error)
    });
  }

  onUserTypeChange() {
    this.selectedUserType = this.filters.userType;
    this.applications = [];
    this.refreshList();
  }

  openHandoverOtpModal(app: any) {
    this.selectedAppForOtp = app;
    this.enteredReceivingOtp = '';
    const modalEl = document.getElementById('handoverOtpModal');
    if (modalEl) {
      new bootstrap.Modal(modalEl).show();
    }
  }

  closeHandoverOtpModal() {
    const modalEl = document.getElementById('handoverOtpModal');
    if (modalEl) {
      const instance = bootstrap.Modal.getInstance(modalEl);
      if (instance) instance.hide();
      document.querySelectorAll('.modal-backdrop').forEach(el => el.remove());
      document.body.classList.remove('modal-open');
      document.body.style.overflow = '';
    }
  }

  isHandoverVerified(app: any): boolean {
    if (!app || !app.AppId) return false;
    const localVerified = localStorage.getItem(`handover_${app.AppId}`) === 'true';
    const apiVerified = app.IsHandoverVerified === true || app.IsHandoverVerified === 1 || app.DeliveryStatus === 'Completed' || app.HandoverDate != null;
    return localVerified || apiVerified;
  }

  sendReceivingOtpModal() {
    if (!this.selectedAppForOtp || !this.selectedAppForOtp.AppId) {
      this.toastService.show('Application data missing!', { class: 'danger' });
      return;
    }
    this.Officeservice.sendReceivingOtp({ AppId: Number(this.selectedAppForOtp.AppId) }).subscribe({
      next: (res: any) => this.toastService.show(res.message || 'OTP sent successfully', { class: 'success' }),
      error: (err: any) => this.toastService.show(err.error?.message || 'Failed to send OTP', { class: 'danger' })
    });
  }

  verifyReceivingOtpModal(): void {
    if (!this.selectedAppForOtp || !this.selectedAppForOtp.AppId) {
      this.toastService.show('Application data missing!', { class: 'danger' });
      return;
    }
    if (!this.enteredReceivingOtp || this.enteredReceivingOtp.trim().length !== 6) {
      this.toastService.show('Please enter a valid 6-digit OTP', { class: 'danger' });
      return;
    }
    const appId = Number(this.selectedAppForOtp.AppId);
    this.Officeservice.verifyReceivingOtp({ AppId: appId, Otp: this.enteredReceivingOtp.trim() }).subscribe({
      next: (res: any) => {
        this.toastService.show(res.message || 'Receiving OTP verified successfully.', { class: 'success' });
        localStorage.setItem(`handover_${appId}`, 'true');
        if (this.selectedAppForOtp) {
          this.selectedAppForOtp.DeliveryStatus = 'Completed';
          this.selectedAppForOtp.HandoverDate = new Date().toISOString();
          this.selectedAppForOtp.IsHandoverVerified = true;
        }
        const index = this.applications.findIndex((x: any) => Number(x.AppId) === appId);
        if (index !== -1) {
          this.applications[index] = { ...this.applications[index], DeliveryStatus: 'Completed', HandoverDate: new Date().toISOString(), IsHandoverVerified: true };
        }
        this.closeHandoverOtpModal();
        if (this.workflowEnabled) this.fetchWorkflowApplications();
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.toastService.show(err.error?.message || 'Invalid or expired OTP', { class: 'danger' });
      }
    });
  }

  fetchAllApplications(status: any): void {
    this.loader = true;
    this.applications = [];
    this.filters['Status'] = Number(status);
    this.selectedUserType = this.filters.userType;

    const payload = Object.fromEntries(
      Object.entries(this.filters).filter(([_, value]) => value != null)
    );

    this.loadApplications(payload).subscribe({
      next: (data: any) => {
        const fullList = this.groupDataByDetailId(data);
        if (Number(status) === 14) {
          this.applications = fullList.filter(app => Number(app.Status) === 14 || app.Status === '14' || app.IsDscSigned === true || app.IsDscSigned === 1 || (app.IssuePermitNo && app.IssuePermitNo !== '-' && app.IssuePermitNo !== ''));
        } else if (Number(status) === 6) {
          this.applications = fullList.filter(app => Number(app.Status) === 6 || app.Status === '6');
        } else if (Number(status) === 5) {
          this.applications = fullList.filter(app => Number(app.Status) === 5 || app.Status === '5');
        } else {
          this.applications = fullList.filter(app => Number(app.Status) === Number(status));
        }
        this.loader = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.applications = [];
        this.loader = false;
        this.cdr.detectChanges();
      }
    });
  }

  groupDataByDetailId(data: any[]): any[] {
    return (data || []).map(app => {
      const groupedData = { req_cl_plain_qty: 0, req_cl_masala_qty: 0, req_fl_spirit_qty: 0, req_fl_malt_qty: 0, req_hotel_bar_qty: 0 };
      if (app.ApplicationDetails && Array.isArray(app.ApplicationDetails)) {
        app.ApplicationDetails.forEach((detail: any) => {
          groupedData.req_cl_plain_qty += Number(detail.req_cl_plain_qty || 0);
          groupedData.req_cl_masala_qty += Number(detail.req_cl_masala_qty || 0);
          groupedData.req_fl_spirit_qty += Number(detail.req_fl_spirit_qty || 0);
          groupedData.req_fl_malt_qty += Number(detail.req_fl_malt_qty || 0);
          groupedData.req_hotel_bar_qty += Number(detail.req_hotel_bar_qty || 0);
        });
      }
      return { ...app, groupedData };
    });
  }

  onActionClick(selectedApplicationValue: any) {
    const appId = selectedApplicationValue.AppId ?? selectedApplicationValue.appId ?? selectedApplicationValue.Id ?? selectedApplicationValue.id;
    if (!appId) {
      this.toastService.show('Application ID missing!', { class: 'danger' });
      return;
    }

    let demandDataObject: any[] = [];
    let demandDataObjectViewMode: any[] = [];

    if (selectedApplicationValue.ApplicationDetails) {
      selectedApplicationValue.ApplicationDetails.forEach((d: any) => {
        const typeMapping: { [key: string]: string } = { '1': 'req_fl_spirit_qty', '2': 'req_fl_malt_qty', '3': 'req_cl_plain_qty', '4': 'req_cl_masala_qty', '5': 'req_hotel_bar_qty' };
        const matchedType = this.ealTypes.find(t => t.Id == d.EALType);
        if (matchedType && typeMapping[d.EALType]) {
          demandDataObject.push({ type: `${matchedType.Type} (${matchedType.Code})`, qty: `${d[typeMapping[d.EALType]]}`, id: `${d.EALType}`, detailId: `${d.DetailId}` });
          let quantity = d.EALType == '1' ? d.Approve_fl_spirit_qty : d.EALType == '2' ? d.Approve_fl_malt_qty : d.EALType == '3' ? d.Approve_cl_plain_qty : d.EALType == '4' ? d.Approve_cl_masala_qty : d.Approve_hotel_bar_qty;
          demandDataObjectViewMode.push({ type: `${matchedType.Type} (${matchedType.Code})`, qty: `${d[typeMapping[d.EALType]]}`, id: `${d.EALType}`, detailId: `${d.DetailId}`, assignedQuantity: quantity });
        }
      });
    }

    const updatedApplicationValue = {
      ...selectedApplicationValue,
      AppId: appId,
      DemandDataObject: demandDataObject,
      DemandDataObjectViewMode: demandDataObjectViewMode,
      StatusName: this.allStatus.find(t => t.Status_Id == selectedApplicationValue.Status),
      WorkflowView: this.workflowEnabled ? { levelId: this.activeLevelId, tab: this.activeTab } : null
    };

    this.Officeservice.setSelectedOfficeSupplierApplication(updatedApplicationValue);
    this.route.navigate(['/office-application', appId]);
  }

  previewPermit(app: any): void { this.fetchSignedOrGeneratedPdf(app, 'preview'); }
  printPermit(app: any): void { this.fetchSignedOrGeneratedPdf(app, 'print'); }
  downloadPermit(app: any): void { this.fetchSignedOrGeneratedPdf(app, 'download'); }

  private fetchSignedOrGeneratedPdf(app: any, mode: 'preview' | 'print' | 'download'): void {
    const appId = Number(app.AppId ?? app.appId ?? app.Id ?? 0);
    const fileName = `Permit_${app.EalApplicationNo ? app.EalApplicationNo.replace(/\//g, '_') : appId}.pdf`;
    const isIssuedOrSigned = Number(this.filters.Status) === 14 || app.IsDscSigned === true || app.IsDscSigned === 1;

    if (isIssuedOrSigned) {
      // Served by the API: the generated permit document when available, otherwise the signed document.
      const signedUrl = this.pdfSignService.getSignedPdfUrl(appId);
      const token = sessionStorage.getItem('auth_token') || sessionStorage.getItem('token') || localStorage.getItem('token') || '';
      fetch(signedUrl, { headers: { Authorization: `Bearer ${token}` } })
        .then(res => { if (!res.ok) throw new Error('Permit document not found'); return res.blob(); })
        .then(blob => this.openPdfBlobInViewer(blob, mode === 'print', mode === 'download' ? `Signed_${fileName}` : undefined))
        .catch(() => this.toastService.show('Permit document not found.', { class: 'danger' }));
    }
  }

  private openPdfBlobInViewer(blob: Blob, autoPrint: boolean = false, downloadName?: string): void {
    const pdfBlob = new Blob([blob], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(pdfBlob);
    if (downloadName) {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    window.URL.revokeObjectURL(blobUrl);
    this.fileViewer.openBlob(pdfBlob, 'Permit', { print: autoPrint, type: 'application/pdf' });
  }

  fillFinancialYears(): void {
    const cur = new Date().getFullYear();
    const m = new Date().getMonth();
    const yr = m < 3 ? cur - 1 : cur;
    this.currentFinancialYear = `${yr}-${yr + 1}`;
    this.filters.FinancialYear = this.currentFinancialYear;
  }

  loadAllMonths(): void {
    this.stockService.getAllMonths().subscribe({ next: (m) => this.allMonths = m });
  }

  resetFilters() {
    this.filters = { FinancialYear: this.currentFinancialYear, Month: null, DateFrom: null, DateTo: null, userType: 'ALL', Status: 1, EALType: null, Search: null };
    if (this.workflowEnabled) this.fetchWorkflowApplications();
    else this.fetchAllApplications(1);
  }
}