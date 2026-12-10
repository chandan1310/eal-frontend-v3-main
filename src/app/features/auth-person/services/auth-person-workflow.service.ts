import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type ApvTab = 'Pending' | 'Verified' | 'Returned' | 'Rejected';

export interface ApvLevel { LevelId: number; LevelName: string; Position: number; IsFirst: boolean; IsLast: boolean; }

export interface ApvMy {
  Installed: boolean; Enabled: boolean; IsAdmin: boolean;
  Levels: ApvLevel[]; MyLevelIds: number[];
}

export interface ApvPerson {
  AuthPersonId: number; SupplierId: number; SupplierName: string;
  AuthPersonName?: string; AuthPersonMobile?: string; AlternateMobile?: string; AuthPersonAddress?: string; PersonName?: string; Designation?: string;
  IdCardType?: string; IdCardPath?: string; PhotoPath?: string; AuthLetterPath?: string;
  VerificationStatus: number; IsActive: boolean; CurrentLevelId?: number | null; CurrentLevelName?: string;
  VerifyRemark?: string; SubmittedDate?: string; LastAction?: string; LastActionBy?: string; LastActionDate?: string; LastActionLevel?: string;
}

export interface ApvHistoryRow { HistoryId: number; LevelName?: string; ActionCode: string; Remarks?: string; ActionByName?: string; ActionDate: string; }
export interface ApvStep { LevelId: number; LevelName: string; State: 'done' | 'current' | 'upcoming' | 'returned' | 'rejected'; }

/** Authorised person verification workflow (api/AuthPersonWorkflow). */
@Injectable({ providedIn: 'root' })
export class AuthPersonWorkflowService {
  private readonly base = `${environment.apiBaseUrl}/AuthPersonWorkflow`;

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private headers(json = true): HttpHeaders {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    const h: any = { Authorization: `Bearer ${token}` };
    if (json) h['Content-Type'] = 'application/json';
    return new HttpHeaders(h);
  }

  // officer
  my(): Observable<ApvMy> { return this.http.get<ApvMy>(`${this.base}/my`, { headers: this.headers() }); }
  queue(levelId: number | null, tab: ApvTab): Observable<{ Enabled: boolean; Items: ApvPerson[] }> {
    const q = `tab=${tab}` + (levelId ? `&levelId=${levelId}` : '');
    return this.http.get<any>(`${this.base}/queue?${q}`, { headers: this.headers() });
  }
  action(body: { AuthPersonId: number; LevelId?: number | null; Action: 'VERIFY' | 'RETURN' | 'REJECT'; Remarks?: string }): Observable<any> {
    return this.http.post(`${this.base}/action`, body, { headers: this.headers() });
  }
  history(authPersonId: number): Observable<{ Items: ApvHistoryRow[]; Steps: ApvStep[]; Status: number }> {
    return this.http.get<any>(`${this.base}/history/${authPersonId}`, { headers: this.headers() });
  }

  // supplier
  myRequests(): Observable<{ Enabled?: boolean; Levels: { LevelId: number; LevelName: string }[]; Items: ApvPerson[] }> {
    return this.http.get<any>(`${this.base}/my-requests`, { headers: this.headers() });
  }
  resubmit(authPersonId: number, form: FormData): Observable<any> {
    return this.http.post(`${this.base}/resubmit/${authPersonId}`, form, { headers: this.headers(false) });
  }

  // admin
  config(): Observable<any> { return this.http.get(`${this.base}/config`, { headers: this.headers() }); }
  enable(enabled: boolean): Observable<any> { return this.http.post(`${this.base}/enable`, { Enabled: enabled }, { headers: this.headers() }); }
  addLevel(name: string): Observable<any> { return this.http.post(`${this.base}/levels`, { LevelName: name }, { headers: this.headers() }); }
  renameLevel(id: number, name: string): Observable<any> { return this.http.put(`${this.base}/levels/${id}`, { LevelName: name }, { headers: this.headers() }); }
  toggleLevel(id: number): Observable<any> { return this.http.post(`${this.base}/levels/${id}/toggle`, {}, { headers: this.headers() }); }
  reorder(ids: number[]): Observable<any> { return this.http.post(`${this.base}/levels/reorder`, { LevelIds: ids }, { headers: this.headers() }); }
  deleteLevel(id: number): Observable<any> { return this.http.delete(`${this.base}/levels/${id}`, { headers: this.headers() }); }
  addUser(levelId: number, userId: number): Observable<any> { return this.http.post(`${this.base}/levels/${levelId}/users`, { UserId: userId }, { headers: this.headers() }); }
  removeUser(mapId: number): Observable<any> { return this.http.delete(`${this.base}/users/${mapId}`, { headers: this.headers() }); }
}
