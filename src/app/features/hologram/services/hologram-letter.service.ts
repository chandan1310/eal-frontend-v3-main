import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface HologramLetterInfo {
  Required: boolean;
  SupplierName?: string; SupplierAddress?: string;
  /** bottles with holograms per category ("Nip", "Pint", "Quart", "Magnum") from the latest Hologram Patrak entry */
  Spirit?: Record<string, number>; SpiritAsOf?: string | null;
  Malt?: Record<string, number>; MaltAsOf?: string | null;
}
export interface HologramLetterUpload { message: string; Token: string; SignerName?: string; SignedOn?: string; FileName?: string; }

/** Hologram Pradaay letter of an FL application (in-state plant) – api/HologramLetter (Database/055). */
@Injectable({ providedIn: 'root' })
export class HologramLetterService {
  private readonly base = `${environment.apiBaseUrl}/HologramLetter`;

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object) { }

  private get token(): string { return isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : ''; }
  private get h(): { headers: HttpHeaders } { return { headers: new HttpHeaders({ Authorization: `Bearer ${this.token}` }) }; }

  info(poIds: string, ealTypeId: number): Observable<HologramLetterInfo> {
    return this.http.get<HologramLetterInfo>(`${this.base}/info?poIds=${encodeURIComponent(poIds)}&ealTypeId=${ealTypeId}`, this.h);
  }
  upload(file: File): Observable<HologramLetterUpload> {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return this.http.post<HologramLetterUpload>(`${this.base}/upload`, fd, this.h);   // no Content-Type: the browser sets the multipart boundary
  }
  attach(appId: number, token: string, fileName?: string): Observable<any> {
    return this.http.post(`${this.base}/attach`, { AppId: appId, Token: token, FileName: fileName || null }, this.h);
  }
  download(appId: number): Observable<Blob> {
    return this.http.get(`${this.base}/${appId}`, { ...this.h, responseType: 'blob' });
  }
}
