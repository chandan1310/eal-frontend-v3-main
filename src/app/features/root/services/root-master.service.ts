import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type RootStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CHANGE_REQUESTED' | 'CHANGE_ALLOWED' | 'REPLACED';

export interface RootLog {
  LogId: number; RootId: number; Action: string; StatusBefore?: string; StatusAfter?: string;
  Remarks?: string; ByName?: string; ByRole?: string; OldRootId?: number; ActionDate: string;
}

export interface RootRow {
  RootId: number; RootNo?: string; SupplierId: number; SupplierName?: string;
  FromPlace: string; ToPlace: string; DistanceKm: number; DurationMinutes: number; RootVia: string; Remarks?: string;
  Status: RootStatus; Version: number; PreviousRootId?: number; ChangeReason?: string; DecisionRemark?: string;
  CreatedOn: string; DecidedOn?: string; UpdatedOn?: string;
  PrevRootNo?: string; PrevFrom?: string; PrevTo?: string; PrevDistanceKm?: number; PrevDurationMinutes?: number; PrevRootVia?: string;
  Stops: string[]; PrevStops?: string[] | null; Logs: RootLog[];
}

export interface RootInput {
  FromPlace: string; ToPlace: string; DistanceKm: number; DurationMinutes: number;
  Stops: string[]; Remarks?: string; ReplacesRootId?: number | null;
}

/** Root Master (api/RootMaster, Database/039). */
@Injectable({ providedIn: 'root' })
export class RootMasterService {
  private readonly base = `${environment.apiBaseUrl}/RootMaster`;
  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private opts() {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }) };
  }

  me(): Observable<{ Installed: boolean; IsSupplier: boolean; IsApprover: boolean }> { return this.http.get<any>(`${this.base}/me`, this.opts()); }

  // supplier
  /** Fixed "From", minimum places on the way, and the supplier's bottling units for "To". */
  formOptions(): Observable<{ From: string; MinStops: number; Units: { UnitId: number; UnitName: string }[] }> {
    return this.http.get<any>(`${this.base}/form-options`, this.opts());
  }
  mine(): Observable<RootRow[]> { return this.http.get<RootRow[]>(`${this.base}/my`, this.opts()); }
  create(input: RootInput): Observable<any> { return this.http.post(this.base, input, this.opts()); }
  requestChange(id: number, remarks: string): Observable<any> { return this.http.post(`${this.base}/${id}/request-change`, { Remarks: remarks }, this.opts()); }

  // Additional Commissioner
  review(tab: 'pending' | 'changes' | 'approved' | 'all'): Observable<{ Pending: number; Changes: number; Items: RootRow[] }> {
    return this.http.get<any>(`${this.base}/review?tab=${tab}`, this.opts());
  }
  decide(id: number, action: 'APPROVE' | 'REJECT' | 'ALLOW_CHANGE' | 'DENY_CHANGE', remarks: string): Observable<any> {
    return this.http.post(`${this.base}/${id}/decide`, { Action: action, Remarks: remarks }, this.opts());
  }
}

/** Shared display helpers. */
export const rootStatusText: Record<string, string> = {
  PENDING: 'Waiting for approval', APPROVED: 'Approved', REJECTED: 'Rejected',
  CHANGE_REQUESTED: 'Change requested', CHANGE_ALLOWED: 'Change allowed – enter new root', REPLACED: 'Old root (replaced)'
};
export const rootStatusClass: Record<string, string> = {
  PENDING: 'rs-amber', APPROVED: 'rs-green', REJECTED: 'rs-red', CHANGE_REQUESTED: 'rs-blue', CHANGE_ALLOWED: 'rs-violet', REPLACED: 'rs-grey'
};
export const rootLogText: Record<string, string> = {
  SUBMITTED: 'Root submitted', NEW_ROOT: 'New root entered', APPROVED: 'Approved', REJECTED: 'Rejected',
  CHANGE_REQUESTED: 'Change requested', CHANGE_ALLOWED: 'Change allowed', CHANGE_DENIED: 'Change denied', REPLACED: 'Replaced by new root'
};
export function durationText(min: number | null | undefined): string {
  const m = Number(min || 0);
  if (!m) return '-';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} hr${r ? ' ' + r + ' min' : ''}` : `${r} min`;
}
