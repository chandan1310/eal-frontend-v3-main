import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface HologramFormRow {
  AppId: number; ApplicationNo?: string; Kind?: 'CL' | 'FL'; CompanyName?: string; PlantName?: string; PermitNo?: string; GatePassNo?: string;
  HandoverDate?: string; Verified: boolean; VerifiedDate?: string; VerifiedBy?: string;
}

export interface HologramForm {
  /** CL: Masala* / Plain* = Masala / Plain.  FL: Masala* = Spirit, Plain* = Malt (Bottle = 1000 ml, Adha = 750 ml, Pav unused). */
  Kind: 'CL' | 'FL';
  AppId: number; Verified: boolean; ApplicationNo?: string; PermitNo?: string; GatePassNo?: string; PlantName?: string;
  CompanyName?: string; CompanyAddress?: string; FormDate?: string; ChallanNo?: string; ChallanDate?: string; Amount?: number | null;
  MasalaTotal: number; PlainTotal: number;
  MasalaBottle: number; MasalaAdha: number; MasalaPav: number; PlainBottle: number; PlainAdha: number; PlainPav: number;
  OpenMasalaBottle: number; OpenMasalaAdha: number; OpenMasalaPav: number; OpenPlainBottle: number; OpenPlainAdha: number; OpenPlainPav: number;
  OpeningSource?: string; Remarks?: string; VerifiedBy?: string; VerifiedDate?: string;
}

/** Hologram Pradaay Form (api/HologramForm, Database/043) – CL and FL, after Permit Received. */
@Injectable({ providedIn: 'root' })
export class HologramFormService {
  private readonly base = `${environment.apiBaseUrl}/HologramForm`;
  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private opts() {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }) };
  }

  /** Sidebar: may this login see the "Hologram Forms" menu (Admin / Distilleries Officer with a plant)? */
  access(): Observable<{ Allowed: boolean }> {
    return this.http.get<{ Allowed: boolean }>(`${this.base}/access`, this.opts());
  }

  list(status: 'pending' | 'verified'): Observable<{ Pending: number; Kinds?: string[]; Items: HologramFormRow[] }> {
    return this.http.get<any>(`${this.base}/list?status=${status}`, this.opts());
  }
  get(appId: number): Observable<HologramForm> { return this.http.get<HologramForm>(`${this.base}/${appId}`, this.opts()); }
  verify(appId: number, body: any): Observable<any> { return this.http.post(`${this.base}/${appId}/verify`, body, this.opts()); }
}
