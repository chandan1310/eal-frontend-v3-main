// count.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class CountService {
  // server address comes from src/environments (environment.ts = local, environment.prod.ts = server build)
  private apiUrl = `${environment.apiBaseUrl}/Get/adminCounts`;


  constructor(private http: HttpClient) { }
  getSummaryAdminCounts(params: any = {}): Observable<any> {
    const token = sessionStorage.getItem('auth_token');
    let headers = new HttpHeaders().set('Authorization', `Bearer ${token}`);

    let httpParams = new HttpParams();
    for (let key in params) {
      if (params[key]) httpParams = httpParams.set(key, params[key]);
    }

    return this.http.get<any>(this.apiUrl, { headers, params: httpParams });
  }

  getUserCounts(): Observable<any> {
    const token = sessionStorage.getItem('auth_token');
    let headers = new HttpHeaders().set('Authorization', `Bearer ${token}`);
    return this.http.get<any>(`${environment.apiBaseUrl}/Get/userCounts`, { headers });
  }

}
