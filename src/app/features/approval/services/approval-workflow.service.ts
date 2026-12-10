import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, of, map, catchError, shareReplay, forkJoin, switchMap } from 'rxjs';
import { environment } from '../../../../environments/environment';

/**
 * Dashboard tabs. First / middle levels: Pending · Approved · Rejected.
 * Final level: Pending · Permit Generate & Digital Sign · Issued · Rejected.
 * Which tabs a level gets is decided by the API from the level's position (Level.Tabs).
 */
export type WorkflowTab = 'Pending' | 'Others' | 'Approved' | 'FinalApproved' | 'Queried' | 'Rejected' | 'PermitDsc' | 'Issued' | 'Completed';

/** Tab names – what the officer sees. Keys stay the same (the API uses them). */
export const WORKFLOW_TAB_LABELS: Record<WorkflowTab, string> = {
  Pending: 'Pending with Me',            // waiting for my action
  Others: 'Pending at Other Levels',     // in process at another level – track only
  Approved: 'Pending at Other Levels',   // old "Forwarded" tab – the API shows these in Others now
  FinalApproved: 'Approved',             // Final Accept given – Digital Sign + Generate Permit is done from here
  Queried: 'Queried',                    // I sent it back with a query
  Rejected: 'Rejected',
  PermitDsc: 'Sign & Generated Permit',  // signed + permit generated – handover OTP at the gate pending
  Issued: 'Permit Issued',               // permit generated: gate OTP → on the way to the bottling plant
  Completed: 'Permit Received'           // the Distilleries Officer received the EAL at the plant
};

/**
 * Derived by the API from the level's position and the "Assign Labels" level – never from its name.
 * REVIEW = before Assign Labels (e.g. Distilleries Office), FIRST = the Assign Labels level (Section).
 */
export type WorkflowResponsibility = 'REVIEW' | 'FIRST' | 'MIDDLE' | 'FINAL';

export interface WorkflowLevelActions {
  CanAssignLabels: boolean;
  CanApprove: boolean;
  CanReject: boolean;
  CanQuery?: boolean;
  RemarksMandatoryOnApprove: boolean;
  RemarksMandatoryOnReject: boolean;
  CanDigitalSign: boolean;
  CanGeneratePermit: boolean;
}

export interface WorkflowLevelInfo {
  LevelId: number;
  LevelName: string;
  LevelCode: string;
  Position: number;
  IsDistrictScoped: boolean;
  IsFirst: boolean;
  IsFinal: boolean;
  /** Middle level given "Final authority" (e.g. Additional Commissioner). */
  CanFinalApprove?: boolean;
  /** Last level, or a level with Final authority. */
  HasFinalPower?: boolean;
  /** Distilleries Office: each user sees only his own bottling plant(s). */
  IsUnitScoped?: boolean;
  /** Only applications of local (in-state) bottling plants come to this level. */
  LocalOnly?: boolean;
  /** This level assigns the labels (Section). */
  IsLabelLevel?: boolean;
  /** After Assign Labels, not last: Commissioner / Addl. Commissioner can give it the final power for an application. */
  CanReceiveFinal?: boolean;
  /** Check Demand Raise: this officer may choose "final approval with me / with the last level". */
  CanChangeFinalAuthority?: boolean;
  FinalLevelName?: string;
  IsMine: boolean;
  /** "FLCL" = FL/CL supplier workflow, "HB" = Hotel/Bar workflow (each has its own levels). */
  WorkflowKey?: 'FLCL' | 'HB';
  WorkflowName?: string;
  Responsibility?: WorkflowResponsibility;
  Tabs?: WorkflowTab[];
  Actions?: WorkflowLevelActions;
}

export interface WorkflowContext {
  WorkflowEnabled: boolean;
  /** Mapped to at least one active level → may open Check Demand Raise. */
  HasAccess: boolean;
  WorkflowName?: string;
  IsAdmin?: boolean;
  ApplicableUserTypes?: string[];
  Levels: WorkflowLevelInfo[];
  MyLevelIds: number[];
  CheckDemandPage?: { PageUrl: string; PageName: string; IconClass: string };
  Statuses?: {
    FinalApprovedStatusId: number;
    PermitGeneratedStatusId: number;
    IssuedStatusId: number;
    RejectedStatusId: number;
    EntryStatusIds: number[];
  };
}

export interface WorkflowQueueItem {
  AppId: number;
  AppStatus?: number;
  CurrentPosition?: number;
  CurrentStage?: string;
  LastActionBy?: string;
  LastActionDate?: string;
  LastActionAtLevel?: string;
  LastActionLevel?: string;   // Others tab: level of the latest action
  ActionByName?: string;
  ActionRemarks?: string;
  // Pending tab of the first level: application came back with a query
  HasQuery?: boolean;
  QueryFromLevel?: string;
  QueryByName?: string;
  QueryDate?: string;
  QueryRemarks?: string;
  ReplyFromLevel?: string;   // a reply to this level's query just came back
  ReplyRemarks?: string;
  SupplierQueryOpen?: boolean;   // first level asked the supplier – waiting for the reply
  SupplierReply?: string;        // the supplier's latest reply
  DeliveryStatus?: string;   // Issued / Completed tabs: 'Completed' once the receiving OTP is verified
  HandoverDate?: string;
  // Permit Generate & Digital Sign / Issued tabs
  DscCompleted?: boolean;
  PermitCompleted?: boolean;
  IsDscSigned?: boolean;
  DscSignerName?: string;
  DscSignedDate?: string;
  IssuePermitNo?: string;
  PermitCreateDate?: string;
  FinalApprovedDate?: string;
  FinalApprovedBy?: string;
  /** Final power for this application was given to this level by … (Pending / Permit tabs). */
  FinalGivenByLevel?: string;
  FinalGivenByName?: string;
  /** Bottling plant of the application (Pending list). */
  BottlingUnitName?: string;
  /** true = local plant, false = outside the state, null = not known. */
  IsLocalPlant?: boolean | null;
}

/** Labels picked in the existing Assign Labels modal (sent with the first-level Accept). */
export interface WorkflowLabelAssignment {
  DetailId: number;
  EalTypeId: number;
  Ranges: { BoxNo?: string; SpoolId?: number; Start: number; End: number }[];
}

const DISABLED_CONTEXT: WorkflowContext = { WorkflowEnabled: false, HasAccess: false, Levels: [], MyLevelIds: [] };

@Injectable({ providedIn: 'root' })
export class ApprovalWorkflowService {
  private readonly baseUrl = `${environment.apiBaseUrl}/ApprovalWorkflow`;
  private context$?: Observable<WorkflowContext>;
  private contextToken = '';
  /**
   * Admin screen only: which workflow is being managed – '' / 'FLCL' = FL/CL, 'HB' = Hotel/Bar.
   * Sent as ?wf=HB. Officer screens leave it empty: the API returns the levels of both workflows and finds
   * the workflow of every application / level by itself.
   */
  workflowKey: '' | 'FLCL' | 'HB' = '';

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private headers(): HttpHeaders {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  }

  /** Headers + ?wf=HB when the admin screen manages the Hotel/Bar workflow (query string: no CORS preflight change). */
  private opts(extra?: HttpParams): { headers: HttpHeaders; params?: HttpParams } {
    let params = extra;
    if (this.workflowKey) params = (params || new HttpParams()).set('wf', this.workflowKey);
    return params ? { headers: this.headers(), params } : { headers: this.headers() };
  }

  private unwrap<T>(obs: Observable<any>): Observable<T> {
    return obs.pipe(map((res: any) => (res?.data ?? res) as T));
  }

  // ------------------------------------------------------------------ runtime

  /**
   * The logged-in user's workflow context. Any failure (API not deployed, tables not installed,
   * network error) resolves to "workflow disabled" so the existing screens keep working.
   */
  getMyContext(forceReload = false): Observable<WorkflowContext> {
    if (!isPlatformBrowser(this.platformId)) return of(DISABLED_CONTEXT);
    if (this.workflowKey) { this.workflowKey = ''; forceReload = true; }   // officer screens always see both workflows
    // Cache per login: a different token (logout → login as another officer) reloads the context.
    const token = sessionStorage.getItem('auth_token') || '';
    if (token !== this.contextToken) { forceReload = true; this.contextToken = token; }
    if (!this.context$ || forceReload) {
      this.context$ = this.unwrap<WorkflowContext>(
        this.http.get(`${this.baseUrl}/my-context`, this.opts())
      ).pipe(
        map(ctx => ({ ...DISABLED_CONTEXT, ...(ctx || {}) })),
        catchError(() => of(DISABLED_CONTEXT)),
        shareReplay(1)
      );
    }
    return this.context$;
  }

  clearContext(): void {
    this.context$ = undefined;
  }

  getQueue(stage: number | string, tab: WorkflowTab): Observable<{ LevelId: number; Tab: string; PreviousLevelName?: string; Items: WorkflowQueueItem[] }> {
    const params = new HttpParams().set('stage', String(stage)).set('tab', tab);
    return this.unwrap(this.http.get(`${this.baseUrl}/queue`, this.opts(params)));
  }

  getApplicationWorkflow(appId: number): Observable<any> {
    return this.unwrap(this.http.get(`${this.baseUrl}/application/${appId}`, this.opts()));
  }

  accept(payload: { AppId: number; LevelId: number; Remarks?: string; Labels?: WorkflowLabelAssignment[]; FinalApprove?: boolean }): Observable<any> {
    return this.http.post(`${this.baseUrl}/accept`, payload, this.opts());
  }

  /** Applicant: plain-words stage of each of my applications (Under review at DEO, Issued, Rejected …). Empty on any error. */
  getMyApplicationsStatus(): Observable<{ AppId: number; Stage: string; Text: string; Note?: string; UpdatedOn?: string; QueryDate?: string }[]> {
    if (!isPlatformBrowser(this.platformId)) return of([]);
    return this.unwrap<any[]>(this.http.get(`${this.baseUrl}/my-applications-status`, this.opts()))
      .pipe(map(r => Array.isArray(r) ? r : []), catchError(() => of([])));
  }

  /**
   * Same list, but every application still under review is checked with its own detail call
   * (the same call the detail page uses), so an open query from the office always shows as Stage 'QUERY'.
   */
  getMyApplicationsStatusWithQueries(): Observable<{ AppId: number; Stage: string; Text: string; Note?: string; UpdatedOn?: string; QueryDate?: string }[]> {
    return this.getMyApplicationsStatus().pipe(
      switchMap(list => {
        const review = list.filter(x => x && (x.Stage === 'REVIEW' || x.Stage === 'QUERY'));
        if (!review.length) return of(list);
        return forkJoin(review.map(x => this.getMyApplicationDetail(x.AppId).pipe(catchError(() => of(null))))).pipe(
          map(details => {
            const q: Record<string, any> = {};
            details.forEach((d, i) => { if (d?.SupplierQuery) q[String(review[i].AppId)] = d.SupplierQuery; });
            return list.map(x => {
              const sq = q[String(x.AppId)];
              return sq ? { ...x, Stage: 'QUERY', Text: `Query from ${sq.LevelName || 'office'} – reply needed`,
                            Note: sq.Remarks || x.Note, QueryDate: sq.Date || x.QueryDate || x.UpdatedOn } : x;
            });
          }),
          catchError(() => of(list)));
      }));
  }

  /** Applicant: status steps, assigned label ranges and public timeline of one own application. */
  getMyApplicationDetail(appId: number): Observable<any> {
    return this.unwrap<any>(this.http.get(`${this.baseUrl}/my-application/${appId}`, this.opts()));
  }

  /** Applicant: reply to the first level's query. */
  replySupplierQuery(appId: number, remarks: string, files: File[] = []): Observable<any> {
    // multipart: reply text + letters / documents / images / videos (no JSON content-type – the browser sets the boundary)
    const fd = new FormData();
    fd.append('Remarks', remarks || '');
    (files || []).forEach(f => fd.append('Files', f, f.name));
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return this.http.post(`${this.baseUrl}/my-application/${appId}/reply`, fd, { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) });
  }

  /** Middle / final level: send the application back to the first level with a question. */
  query(payload: { AppId: number; LevelId: number; Remarks: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/query`, payload, this.opts());
  }

  reject(payload: { AppId: number; LevelId: number; Remarks: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/reject`, payload, this.opts());
  }

  /** Final level, step 2 – the API refuses it until the Digital Sign (step 1) has been recorded. */
  generatePermit(payload: { AppId: number; Remarks?: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/generate-permit`, payload, this.opts());
  }

  /** Distilleries Officer: EAL received at the plant after the gate OTP → Permit Received (Database/050). */
  receiveEal(payload: { AppId: number; Remarks?: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/receive-eal`, payload, this.opts());
  }

  // ------------------------------------------------------------------ administration

  getConfig(): Observable<any> {
    return this.unwrap(this.http.get(`${this.baseUrl}/config`, this.opts()));
  }

  saveConfig(payload: { WorkflowName?: string; ApplicableUserTypes?: string; IsActive: boolean }): Observable<any> {
    return this.http.put(`${this.baseUrl}/config`, payload, this.opts());
  }

  createLevel(payload: any): Observable<any> {
    return this.http.post(`${this.baseUrl}/levels`, payload, this.opts());
  }

  updateLevel(levelId: number, payload: any): Observable<any> {
    return this.http.put(`${this.baseUrl}/levels/${levelId}`, payload, this.opts());
  }

  reorderLevels(levelIds: number[]): Observable<any> {
    return this.http.post(`${this.baseUrl}/levels/reorder`, { LevelIds: levelIds }, this.opts());
  }

  deactivateLevel(levelId: number, moveToLevelId?: number | null): Observable<any> {
    return this.http.post(`${this.baseUrl}/levels/${levelId}/deactivate`, { MoveToLevelId: moveToLevelId ?? null }, this.opts());
  }

  activateLevel(levelId: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/levels/${levelId}/activate`, {}, this.opts());
  }

  deleteLevel(levelId: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/levels/${levelId}`, this.opts());
  }

  getLevelUsers(levelId: number): Observable<any[]> {
    return this.unwrap<any[]>(this.http.get(`${this.baseUrl}/levels/${levelId}/users`, this.opts()));
  }

  getMappableUsers(): Observable<any[]> {
    return this.unwrap<any[]>(this.http.get(`${this.baseUrl}/users`, this.opts()));
  }

  saveMapping(levelId: number, userId: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/mappings`, { LevelId: levelId, UserId: userId }, this.opts());
  }

  /** Check Demand Raise: officer of the level before the last one – final approval with me (true) or with the last level. */
  setMyFinalAuthority(levelId: number, enabled: boolean): Observable<any> {
    return this.http.post(`${this.baseUrl}/my-levels/${levelId}/final-authority`, { Enabled: enabled }, this.opts());
  }

  /** Check Demand Raise: Commissioner / Addl. Commissioner gives a lower level (DEO, ADO …) the final power, or takes it back. */
  giveFinal(myLevelId: number, targetLevelId: number, enabled: boolean): Observable<any> {
    return this.http.post(`${this.baseUrl}/my-levels/${myLevelId}/give-final/${targetLevelId}`, { Enabled: enabled }, this.opts());
  }

  /** Admin: give / take away "Final authority" on a middle level. */
  setFinalAuthority(levelId: number, enabled: boolean): Observable<any> {
    return this.http.post(`${this.baseUrl}/levels/${levelId}/final-authority`, { Enabled: enabled }, this.opts());
  }

  /** Admin: bottling plants of a Distilleries Office officer – he sees only these plants' applications. */
  saveUserUnits(userId: number, unitIds: number[]): Observable<any> {
    return this.http.put(`${this.baseUrl}/users/${userId}/units`, { UnitIds: unitIds }, this.opts());
  }

  /** Admin: this level assigns the labels (Section). Levels before it only Accept / answer queries. */
  setLabelLevel(levelId: number): Observable<any> {
    return this.http.post(`${this.baseUrl}/levels/${levelId}/assign-labels`, {}, this.opts());
  }

  /** Commissioner / Addl. Commissioner: give the final power for ONE application to a lower level. */
  delegateFinal(payload: { AppId: number; LevelId: number; TargetLevelId: number; Remarks: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/delegate-final`, payload, this.opts());
  }

  toggleMapping(mappingId: number): Observable<any> {
    return this.http.put(`${this.baseUrl}/mappings/${mappingId}/toggle`, {}, this.opts());
  }
}
