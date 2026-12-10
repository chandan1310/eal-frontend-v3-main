import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';
import { environment } from '../../../../environments/environment';

/** One EAL type's hologram settings (dbo.HologramMaster). */
export interface HologramRule {
  EALTypeId: number;
  Name: string;
  Type: string;
  Code: string;
  SeriesPrefix?: string | null;
  LabelsPerSpool: number;
  SpoolsPerBox: number;
  LabelsPerBox: number;
  MinApplyQty: number;
  ApplyMultiple: number;
  NextStartNo: number;
  IsActive: boolean;
  Remarks?: string | null;
  LastNumberInStock: number;
  SpoolsInStock: number;
  Saved: boolean;
}

export interface AutoAssignRange { BoxNo: string; BoxId: number; SpoolId: number; Start: number; End: number; Qty: number; FullSpool: boolean; }
export interface AutoAssignLine {
  DetailId: number; EalTypeId: number; TypeName: string;
  Requested: number; Assigned: number; Short: number; LabelsPerSpool: number;
  Warning?: string | null; Ranges: AutoAssignRange[];
}

/** Defaults used until Database/011_Hologram_Master.sql is run (same as the old fixed values). */
export const DEFAULT_HOLOGRAM = { LabelsPerSpool: 10000, SpoolsPerBox: 9, MinApplyQty: 10000, ApplyMultiple: 10000 };

@Injectable({ providedIn: 'root' })
export class HologramService {
  private readonly base = `${environment.apiBaseUrl}/Hologram`;
  private rules$?: Observable<HologramRule[]>;

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private headers(): HttpHeaders {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  }

  /** { Installed, Items } – full list for the Hologram Master page. */
  list(): Observable<{ Installed: boolean; CanEdit?: boolean; Items: HologramRule[] }> {
    return this.http.get<any>(this.base, { headers: this.headers() });
  }

  /** Cached rules for forms (supplier quantity check, dispatch). Never errors – falls back to []. */
  rules(force = false): Observable<HologramRule[]> {
    if (!this.rules$ || force) {
      this.rules$ = this.list().pipe(
        map(r => Array.isArray(r?.Items) ? r.Items : []),
        catchError(() => of([] as HologramRule[])),
        shareReplay(1)
      );
    }
    return this.rules$;
  }

  update(ealTypeId: number, dto: Partial<HologramRule>): Observable<any> {
    this.rules$ = undefined;
    return this.http.put(`${this.base}/${ealTypeId}`, dto, { headers: this.headers() });
  }

  /** Labels picked automatically for an application (first level). */
  autoAssign(appId: number): Observable<{ AppId: number; Lines: AutoAssignLine[]; Complete: boolean }> {
    return this.http.get<any>(`${this.base}/auto-assign/${appId}`, { headers: this.headers() });
  }

  /** Every spool in stock with its state (Free / Part / Assigned / Used). */
  spools(q: { ealTypeId?: number | null; state?: string; search?: string; page?: number; pageSize?: number }): Observable<SpoolListResult> {
    const p: string[] = [];
    if (q.ealTypeId) p.push(`ealTypeId=${q.ealTypeId}`);
    if (q.state) p.push(`state=${encodeURIComponent(q.state)}`);
    if (q.search) p.push(`search=${encodeURIComponent(q.search)}`);
    p.push(`page=${q.page || 1}`, `pageSize=${q.pageSize || 50}`);
    return this.http.get<SpoolListResult>(`${this.base}/spools?${p.join('&')}`, { headers: this.headers() });
  }

  /** Box (peti) wise stock with spools inside. */
  boxes(q: { ealTypeId?: number | null; state?: string; search?: string; page?: number; pageSize?: number }): Observable<BoxListResult> {
    const p: string[] = [];
    if (q.ealTypeId) p.push(`ealTypeId=${q.ealTypeId}`);
    if (q.state) p.push(`state=${encodeURIComponent(q.state)}`);
    if (q.search) p.push(`search=${encodeURIComponent(q.search)}`);
    p.push(`page=${q.page || 1}`, `pageSize=${q.pageSize || 25}`);
    return this.http.get<BoxListResult>(`${this.base}/boxes?${p.join('&')}`, { headers: this.headers() });
  }

  /** Who changed what in the Hologram Master (latest first). */
  history(ealTypeId?: number | null): Observable<{ Installed: boolean; Items: HologramLogRow[] }> {
    const q = ealTypeId ? `?ealTypeId=${ealTypeId}` : '';
    return this.http.get<any>(`${this.base}/history${q}`, { headers: this.headers() });
  }

  /** Rule of one type, or the defaults. */
  static ruleFor(rules: HologramRule[], ealTypeId: any): typeof DEFAULT_HOLOGRAM & Partial<HologramRule> {
    return rules.find(r => String(r.EALTypeId) === String(ealTypeId)) || { ...DEFAULT_HOLOGRAM };
  }
}

export interface SpoolRow {
  EalTypeId: number; TypeName: string; BoxNo: string; SpoolId: number; StartNo: number; EndNo: number;
  Labels: number; Given: number; Free: number; State: 'Free' | 'Part' | 'Assigned' | 'Used'; StockStatus: string;
  EntryDate?: string; DcNo?: string;
}
export interface SpoolListResult {
  Total: number; Page: number; PageSize: number;
  Summary: { Free: number; Part: number; Assigned: number; Used: number; FreeLabels: number };
  Items: SpoolRow[];
}

export interface HologramLogRow {
  LogId: number; EalTypeId: number; TypeName: string; ChangedBy: string; Role: string; ChangedOn: string;
  Changes: { Field: string; Old: any; New: any }[];
}

export interface BoxRow {
  BoxId: number; BoxNo: string; EalTypeId: number; TypeName: string; EntryDate?: string; DcNo?: string;
  StartNo: number; EndNo: number; Spools: number; FreeSpools: number; Labels: number; Given: number; Free: number;
  State: 'Free' | 'Part' | 'Full';
  SpoolList: { SpoolId: number; StartNo: number; EndNo: number; Labels: number; Given: number; Free: number; State: string }[];
}
export interface BoxListResult {
  Total: number; Page: number; PageSize: number;
  Summary: { Boxes: number; Free: number; Part: number; Full: number; FreeLabels: number };
  Items: BoxRow[];
}
