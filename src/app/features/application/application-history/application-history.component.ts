import { Component, OnInit } from '@angular/core';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StockService } from '../../stock/services/stock.service';
import { ApplicationformService } from '../services/applicationform.service';
import { Router, RouterLink } from '@angular/router';
import { jwtDecode } from 'jwt-decode';
import { ApprovalWorkflowService } from '../../approval/services/approval-workflow.service';

@Component({
  selector: 'app-application-history',
  standalone: true,
  imports: [SidebarComponent, CommonModule, FormsModule],
  templateUrl: './application-history.component.html',
  styleUrl: './application-history.component.css'
})
export class ApplicationHistoryComponent implements OnInit {

  financialYears: string[] = [];
  ealTypes: any[] = [];
  allStatus: any[] = [];
  applicationHistory: any[] = [];
  fullApplicationHistory: any[] = [];
  loader: boolean = true;
  userType: string | null = null;
  selectedApplication: any = {};

  // Pagination Properties
  currentPage: number = 1;
  itemsPerPage: number = 10;
  Math = Math; // Exposed to template for calculation

  filter = {
    financialYear: '',
    status: ''
  };

  constructor(
    private stockService: StockService,
    private applicationFormService: ApplicationformService,
    private route: Router,
    private approvalWorkflowService: ApprovalWorkflowService
  ) { }

  /** AppId -> where the application is (from the approval workflow), shown under the status badge. */
  workflowStage: Record<string, { Stage: string; Text: string; Note?: string; UpdatedOn?: string }> = {};

  private loadWorkflowStages(): void {
    this.approvalWorkflowService.getMyApplicationsStatusWithQueries().subscribe({
      next: list => {
        const m: Record<string, any> = {};
        (Array.isArray(list) ? list : []).forEach((x: any) => { if (x && x.AppId != null) m[String(x.AppId)] = x; });
        this.workflowStage = m;
        this.queryFirst();
      },
      error: () => { this.workflowStage = {}; }   // stage line is optional – never break the list
    });
  }

  /** Applications with an open query from the office (supplier must reply). */
  isQuery(app: any): boolean { return this.workflowStage[String(app?.AppId)]?.Stage === 'QUERY'; }
  get queryApps(): any[] { return this.fullApplicationHistory.filter(a => this.isQuery(a)); }

  /** Queried applications on top, the rest by date (newest first). */
  private queryFirst(): void {
    const byDate = (a: any, b: any) => (new Date(b.CreateDate).getTime() || 0) - (new Date(a.CreateDate).getTime() || 0);
    const sort = (list: any[]) => [...list].sort((a, b) => (Number(this.isQuery(b)) - Number(this.isQuery(a))) || byDate(a, b));
    this.fullApplicationHistory = sort(this.fullApplicationHistory);
    this.applicationHistory = sort(this.applicationHistory);
    this.currentPage = 1;
  }

  openQuery(app: any): void { this.route.navigate(['/application-detail', app.AppId]); }

  /** Demand lines for the card – always an array (never throws on old / odd rows). */
  demandLines(app: any): string[] {
    const v = app?.DemandNos;
    const list = typeof v === 'string' ? v.split(', ').filter(x => x.trim() !== '') : [];
    return list.length ? list : ['-'];
  }

  /** View Details for every workflow status (status may come as number or text). */
  canView(app: any): boolean {
    return ['1', '3', '4', '5', '6', '14'].includes(String(app?.Status ?? '').trim());
  }

  /** Safe date text – a bad value shows '-' instead of stopping the page. */
  safeDate(v: any, withTime = false): string {
    if (!v) return '-';
    const d = new Date(v);
    if (isNaN(d.getTime())) return '-';
    const p = (n: number) => String(n).padStart(2, '0');
    const day = `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
    return withTime ? `${day} ${p(d.getHours())}:${p(d.getMinutes())}` : day;
  }

  // ---- card design helpers
  readonly steps = ['Submitted', 'Under Review', 'Approved', 'Permit Issued', 'Received'];
  stageOf(app: any): string { return this.workflowStage[String(app?.AppId)]?.Stage || ''; }
  /** How far the application has come on the steps above (0-based). */
  stepIndex(app: any): number {
    const st = this.stageOf(app), s = String(app?.Status ?? '');
    if (st === 'COMPLETED') return 4;
    if (st === 'ISSUED' || s === '14') return 3;
    if (st === 'APPROVED' || s === '5' || s === '6') return 2;
    if (st === 'REVIEW' || st === 'QUERY' || s === '1') return 1;
    return 0;
  }
  /** Under Review is an ongoing step; from Approved on, the reached step is done and the next one is waiting. */
  stepDone(app: any, k: number): boolean { const i = this.stepIndex(app); return i <= 1 ? k < i : k <= i; }
  stepCur(app: any, k: number): boolean { const i = this.stepIndex(app); return i <= 1 ? k === i : k === i + 1; }
  isRejected(app: any): boolean { const s = String(app?.Status ?? ''); return this.stageOf(app) === 'REJECTED' || s === '2' || s === '4'; }
  /** Card colour: query (red), rejected (red), issued / received (green), approved (blue), else in process (amber). */
  tone(app: any): string {
    if (this.isQuery(app)) return 'query';
    if (this.isRejected(app)) return 'bad';
    const i = this.stepIndex(app);
    return i >= 3 ? 'ok' : i === 2 ? 'info' : 'warn';
  }
  /** "COUNTRY LIQUOR-(PL): 10000" → name + quantity. */
  demandPart(line: string): { name: string; qty: string } {
    const m = /^(.*):\s*([\d,]+)\s*$/.exec(line || '');
    return m ? { name: m[1].trim(), qty: Number(m[2].replace(/,/g, '')).toLocaleString('en-IN') } : { name: line, qty: '' };
  }
  get stats(): { total: number; process: number; issued: number; query: number } {
    const list = this.fullApplicationHistory || [];
    return {
      total: list.length,
      issued: list.filter(a => this.stepIndex(a) >= 3).length,
      query: list.filter(a => this.isQuery(a)).length,
      process: list.filter(a => !this.isRejected(a) && !this.isQuery(a) && this.stepIndex(a) < 3).length
    };
  }
  get totalPages(): number { return Math.max(1, Math.ceil(this.applicationHistory.length / this.itemsPerPage)); }
  get pageNums(): number[] {
    const n = this.totalPages, p = Math.min(this.currentPage, n), start = Math.max(1, Math.min(p - 2, n - 4));
    return Array.from({ length: Math.min(5, n) }, (_, i) => start + i);
  }
  clearFilters(): void { this.filter.financialYear = ''; this.filter.status = ''; this.applyFilter(); }

  stageClass(stage: string): string {
    switch (stage) {
      case 'ISSUED': return 'text-success';
      case 'REJECTED': return 'text-danger';
      case 'APPROVED': return 'text-primary';
      default: return 'text-warning';
    }
  }

  ngOnInit(): void {
    this.getUserType();
    this.loadEalTypes();
    this.loadStatusMasters();
    this.loadFinancialYears();
  }

  // --- Pagination Helpers ---
  // Ensure this is inside the class, not outside of it
  get paginatedHistory() {
    const startIndex = (this.currentPage - 1) * this.itemsPerPage;
    return this.applicationHistory.slice(startIndex, startIndex + this.itemsPerPage);
  }
  changePage(page: number) {
    if (page >= 1 && page <= Math.ceil(this.applicationHistory.length / this.itemsPerPage)) {
      this.currentPage = page;
    }
  }

  loadFinancialYears() {
    const currentYear = new Date().getFullYear();
    const years: string[] = [];
    years.push(`${currentYear - 1}-${currentYear}`);
    years.push(`${currentYear}-${currentYear + 1}`);
    years.push(`${currentYear + 1}-${currentYear + 2}`);
    this.financialYears = years;
  }

  getUserType() {
    const token = sessionStorage.getItem('auth_token');
    if (token) {
      const decodedToken: any = jwtDecode(token);
      this.userType = decodedToken['UserType'];
    }
  }

  loadEalTypes(): void {
    this.stockService.ealtypes().subscribe({
      next: (eals) => {
        this.ealTypes = eals;
        this.getSupplierApplicationHistory();
      },
      error: (err) => {
        console.error('Error fetching EAL Types:', err);
        this.getSupplierApplicationHistory();
      }
    });
  }

  loadStatusMasters(): void {
    this.applicationFormService.getStatusMasters().subscribe({
      next: (response) => this.allStatus = response,
      error: (err) => console.error('Error fetching Status Masters:', err)
    });
  }

  getSupplierApplicationHistory(page: number = 1) {
    this.loader = true;
    this.currentPage = page;
    const currentDate = new Date();
    let year = currentDate.getFullYear();
    if (currentDate.getMonth() < 3) year--;

    const params = {
      financialYear: `${year}-${year + 1}`,
      userType: this.userType,
      pageNumber: this.currentPage,
      pageSize: this.itemsPerPage
    };

    this.applicationFormService.applicationHistoryByYear(params).subscribe({
      next: (response: any) => {
        const rows: any[] = Array.isArray(response) ? response : [];
        const formatted = rows.map((app: any) => { try {
          let demandData: any[] = [];
          let demandDataObject: any[] = [];
          let demandDataObjectViewMode: any[] = [];
          // console.log('Processing application:', app);
          if (app.ApplicationDetails || app.req_cl_plain_qty !== undefined) {
            const detailsArray = app.ApplicationDetails || [app];
            detailsArray.forEach((d: any) => {
              const typeMapping: { [key: string]: string } = {
                '1': 'req_fl_spirit_qty',
                '2': 'req_fl_malt_qty',
                '3': 'req_cl_plain_qty',
                '4': 'req_cl_masala_qty',
                '5': 'req_hotel_bar_qty'
              };

              const matchedType = (this.ealTypes || []).find((t: any) => t.Id == d.EALType);
              if (matchedType && typeMapping[d.EALType]) {
                demandData.push(`${matchedType.Type}-(${matchedType.Code}): ${d[typeMapping[d.EALType]]}`);
                demandDataObject.push({ type: `${matchedType.Type} (${matchedType.Code})`, qty: `${d[typeMapping[d.EALType]]}` });
              }

              let quantity = 0;
              switch (String(d.EALType)) {
                case '1': quantity = d.Approve_fl_spirit_qty; break;
                case '2': quantity = d.Approve_fl_malt_qty; break;
                case '3': quantity = d.Approve_cl_plain_qty; break;
                case '4': quantity = d.Approve_cl_masala_qty; break;
                case '5': quantity = d.Approve_hotel_bar_qty; break;
              }

              demandDataObjectViewMode.push({
                type: matchedType ? `${matchedType.Type} (${matchedType.Code})` : 'Unknown',
                qty: `${d[typeMapping[d.EALType]] || 0}`,
                id: `${d.EALType}`,
                detailId: `${d.DetailId || 0}`,
                assignedQuantity: quantity
              });
            });
          }

          const normalizedStatus = app.Status || app.status;
          const statusName = (this.allStatus || []).find((t: any) => String(t.Status_Id) === String(normalizedStatus));

          let formattedPOs = '-';
          if (app.PurchaseOrderNos) {
            formattedPOs = [...new Set(app.PurchaseOrderNos.split(','))]
              .filter(x => (x as string).trim() !== '').join(', ');
          }

          let formattedChallans = '-';
          if (app.ChallanNos) {
            formattedChallans = [...new Set(app.ChallanNos.split(','))]
              .filter(x => (x as string).trim() !== '').join(', ');
          }

          return {
            ...app,
            CreateDate: app.CreateDate || app.createDate,
            Company_Name: app.Company_name || app.Company_Name,
            Status: normalizedStatus,
            PurchaseOrderNos: formattedPOs || '-',
            ChallanNos: formattedChallans || '-',
            DemandNos: demandData.length > 0 ? demandData.join(', ') : '-',
            DemandDataObject: demandDataObject,
            StatusName: statusName ? statusName.Status_Name : (normalizedStatus === '1' ? 'Pending' : 'Unknown'),
            DemandDataObjectViewMode: demandDataObjectViewMode,
            PersonName: app.PersonName || '-',
            Designation: app.Designation || '-',
            Photo: app.Photo || null,
          };
        } catch (e) {
          console.error('Application history row could not be prepared:', app?.AppId, e);
          return { ...app, DemandNos: '-', DemandDataObject: [], DemandDataObjectViewMode: [], StatusName: app?.Status_Name || 'Pending' };
        } });

        // Sorting
        formatted.sort((a: any, b: any) => (new Date(b.CreateDate).getTime() || 0) - (new Date(a.CreateDate).getTime() || 0));

        this.fullApplicationHistory = formatted;
        this.applicationHistory = [...formatted];
        this.loadWorkflowStages();
        this.currentPage = 1; // Reset to page 1
        this.loader = false;
      },
      error: (err) => {
        console.error("Error loading application history:", err);
        this.loader = false;
      }
    });
  }

  applyFilter() {
    let filtered = [...this.fullApplicationHistory];
    if (this.filter.financialYear) {
      filtered = filtered.filter(x => x.FinancialYear === this.filter.financialYear);
    }
    if (this.filter.status) {
      const searchStatus = String(this.filter.status).trim().toLowerCase();
      filtered = filtered.filter(x =>
        String(x.Status).trim().toLowerCase() === searchStatus ||
        (x.StatusName && String(x.StatusName).trim().toLowerCase() === searchStatus)
      );
    }
    this.applicationHistory = filtered;
    this.currentPage = 1; // Reset to page 1
  }

  // onActionClick(mode: string, selectedApplicationValue: any) {
  //   this.applicationFormService.setSelectedSupplierApplication(mode, selectedApplicationValue);
  //   this.route.navigate(['/application-detail', selectedApplicationValue['AppId']]);
  // }
  onActionClick(mode: string, selectedApplicationValue: any) {
    const appId = selectedApplicationValue['AppId'] || selectedApplicationValue['appId'] || selectedApplicationValue['id'];

    if (!appId) {
      console.error("AppId not found in application object:", selectedApplicationValue);
      return;
    }

    this.applicationFormService.setSelectedSupplierApplication(mode, selectedApplicationValue);
    this.route.navigate(['/application-detail', appId]);
  }

  isEmptyObject(obj: any): boolean {
    return obj && Object.keys(obj).length === 0;
  }
}

