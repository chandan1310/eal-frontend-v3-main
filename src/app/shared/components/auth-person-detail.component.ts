import { ChangeDetectorRef, Component, HostListener, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { FileViewerService } from '../services/file-viewer.service';

interface DocFile { label: string; url: string; isImage: boolean; isPdf: boolean; }

/**
 * Popup with the full Authorised Person record of an application: details, photo, ID card and letter.
 *
 *   <app-auth-person-detail #authView></app-auth-person-detail>
 *   <a (click)="authView.open(officeAppId)">Authorised Person</a>
 */
@Component({
  selector: 'app-auth-person-detail',
  standalone: true,
  imports: [CommonModule],
  template: `
  @if (show) {
  <div class="apd-backdrop" (click)="close()">
    <div class="apd-modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
      <div class="apd-head">
        <span><i class="fa fa-user-circle"></i> Authorised Person</span>
        <button type="button" class="apd-x" (click)="close()" aria-label="Close">&times;</button>
      </div>

      <div class="apd-body">
        @if (loading) {
          <p class="apd-msg">Loading...</p>
        } @else if (error) {
          <p class="apd-msg apd-err">{{ error }}</p>
        } @else {
          <div class="apd-top">
            @if (photo) {
              <a role="button" (click)="view(photo, 'Photo')" title="Open photo"><img class="apd-photo" [src]="photo" alt="Photo"></a>
            } @else {
              <div class="apd-photo apd-nophoto"><i class="fa fa-user"></i></div>
            }
            <div>
              <div class="apd-name">{{ name }}</div>
              @if (p?.Designation) { <div class="apd-sub">{{ p.Designation }}</div> }
              @if (p) {
                <span class="apd-badge" [class.ok]="p.VerificationStatus == 1" [class.bad]="p.VerificationStatus == 2">
                  {{ p.VerificationText }}
                </span>
                <span class="apd-badge" [class.ok]="isActive" [class.off]="!isActive">{{ isActive ? 'Active' : 'Inactive' }}</span>
              }
            </div>
          </div>

          <table class="apd-table">
            <tbody>
              @for (r of rows; track r.label) {
                <tr><th>{{ r.label }}</th><td>{{ r.value }}</td></tr>
              }
            </tbody>
          </table>

          @if (!found) {
            <p class="apd-note">
              <i class="fa fa-info-circle"></i>
              Only the details written on the application are available. No matching record was found in the supplier's Authorised Person list.
            </p>
          }

          @if (docs.length) {
            <div class="apd-sec">Documents</div>
            <div class="apd-docs">
              @for (d of docs; track d.label) {
                <a class="apd-doc" role="button" (click)="view(d.url, d.label)" [title]="'Open ' + d.label">
                  @if (d.isImage) {
                    <img [src]="d.url" [alt]="d.label">
                  } @else {
                    <div class="apd-file"><i class="fa" [class.fa-file-pdf-o]="d.isPdf" [class.fa-file-o]="!d.isPdf"></i></div>
                  }
                  <span>{{ d.label }}</span>
                </a>
              }
            </div>
          }
        }
      </div>

      <div class="apd-foot">
        <button type="button" class="apd-btn" (click)="close()">Close</button>
      </div>
    </div>
  </div>
  }
  `,
  styles: [`
    :host { display: contents; }
    .apd-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.4); z-index: 1060;
      display: flex; align-items: center; justify-content: center; padding: 16px; }
    .apd-modal { background: #fff; border-radius: 8px; width: 100%; max-width: 620px; max-height: 90vh;
      display: flex; flex-direction: column; box-shadow: 0 10px 30px rgba(0,0,0,.2); }
    .apd-head { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px;
      border-bottom: 1px solid #dee2e6; font-weight: 600; font-size: 16px; color: #1e3a6e; }
    .apd-head .fa { margin-right: 6px; }
    .apd-x { border: 0; background: transparent; font-size: 24px; line-height: 1; color: #6c757d; cursor: pointer; }
    .apd-body { padding: 16px; overflow-y: auto; }
    .apd-msg { margin: 16px 0; text-align: center; color: #6c757d; }
    .apd-err { color: #dc3545; }
    .apd-top { display: flex; gap: 16px; align-items: center; margin-bottom: 14px; }
    .apd-photo { width: 96px; height: 96px; border-radius: 8px; object-fit: cover; border: 1px solid #dee2e6; display: block; }
    .apd-nophoto { display: flex; align-items: center; justify-content: center; background: #f1f5fb; color: #adb5bd; font-size: 40px; }
    .apd-name { font-size: 18px; font-weight: 700; color: #212529; }
    .apd-sub { color: #6c757d; margin-bottom: 4px; }
    .apd-badge { display: inline-block; margin: 4px 6px 0 0; padding: 2px 10px; border-radius: 10px; font-size: 12px;
      font-weight: 600; background: #fff3cd; color: #856404; }
    .apd-badge.ok { background: #d1e7dd; color: #0f5132; }
    .apd-badge.bad { background: #f8d7da; color: #842029; }
    .apd-badge.off { background: #e9ecef; color: #495057; }
    .apd-table { width: 100%; border-collapse: collapse; font-size: 14px; }
    .apd-table th, .apd-table td { border: 1px solid #dee2e6; padding: 8px 10px; vertical-align: top; }
    .apd-table th { width: 38%; background: #f1f5fb; font-weight: 600; color: #333; }
    .apd-note { margin: 10px 0 0; font-size: 13px; color: #6c757d; }
    .apd-sec { margin: 16px 0 8px; font-weight: 600; color: #1e3a6e; }
    .apd-docs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .apd-doc { cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 6px; text-decoration: none; color: #0d6efd;
      border: 1px solid #dee2e6; border-radius: 8px; padding: 8px; font-size: 13px; font-weight: 600; }
    .apd-doc:hover { background: #f8f9fa; }
    .apd-doc img { width: 100%; height: 110px; object-fit: contain; background: #f8f9fa; border-radius: 4px; }
    .apd-file { width: 100%; height: 110px; display: flex; align-items: center; justify-content: center;
      background: #f8f9fa; border-radius: 4px; font-size: 42px; color: #dc3545; }
    .apd-foot { padding: 10px 16px; border-top: 1px solid #dee2e6; text-align: right; }
    .apd-btn { border: 1px solid #ced4da; background: #fff; border-radius: 6px; padding: 5px 16px; cursor: pointer; }
    .apd-btn:hover { background: #f8f9fa; }
    @media (max-width: 576px) { .apd-docs { grid-template-columns: repeat(2, 1fr); } }
  `]
})
export class AuthPersonDetailComponent {
  show = false;
  loading = false;
  error = '';
  found = false;
  p: any = null;
  name = '';
  photo = '';
  isActive = false;
  rows: { label: string; value: string }[] = [];
  docs: DocFile[] = [];

  constructor(private http: HttpClient, private cdr: ChangeDetectorRef, @Inject(PLATFORM_ID) private platformId: Object,
    private fileViewer: FileViewerService) { }

  /** Opens inside the app – the file path is never shown in the address bar. */
  view(url: string, label: string): void { this.fileViewer.openPath(url, `${this.name} - ${label}`); }

  @HostListener('document:keydown.escape')
  onEsc(): void { if (this.show) this.close(); }

  open(appId: number | string): void {
    if (!appId) return;
    this.show = true; this.loading = true; this.error = '';
    this.p = null; this.rows = []; this.docs = []; this.photo = ''; this.found = false;
    this.cdr.detectChanges();

    this.http.get<any>(`${environment.apiBaseUrl}/AuthPerson/for-application/${appId}`, { headers: this.headers() })
      .subscribe({
        next: res => { this.build(res?.data ?? res ?? {}); this.loading = false; this.cdr.detectChanges(); },
        error: err => {
          this.loading = false;
          this.error = err?.status === 404 ? 'Not found.' : (err?.error?.message || 'Authorised person details could not be loaded.');
          this.cdr.detectChanges();
        }
      });
  }

  close(): void { this.show = false; this.cdr.detectChanges(); }

  private build(res: any): void {
    const app = res.OnApplication || {};
    const p = res.Person || null;
    this.found = !!res.Found && !!p;
    this.p = p;
    this.isActive = !!p && (p.IsActive === true || p.IsActive === 1 || p.IsActive === '1');
    this.name = (p?.AuthPersonName || p?.PersonName || app.Name || '-');
    this.photo = this.url(p?.PhotoPath);

    const v = (x: any) => (x == null || String(x).trim() === '' ? null : String(x).trim());
    const all: { label: string; value: string | null }[] = [
      { label: 'Name', value: v(p?.AuthPersonName) || v(app.Name) },
      { label: 'Person Name', value: p && v(p.PersonName) !== v(p.AuthPersonName) ? v(p.PersonName) : null },
      { label: 'Designation', value: v(p?.Designation) },
      { label: 'Mobile', value: v(p?.AuthPersonMobile) || v(app.Phone) },
      { label: 'Address', value: v(p?.AuthPersonAddress) || v(app.Address) },
      { label: 'Supplier', value: v(p?.SupplierName) },
      { label: 'ID Card Type', value: v(p?.IdCardType) },
      { label: 'ID Card No.', value: v(p?.IdCardNo) && !String(p.IdCardNo).startsWith('/uploads') ? v(p.IdCardNo) : null },
      { label: 'Added On', value: this.date(p?.CreatedDate ?? p?.CreatedAt ?? p?.Created_On) }
    ];
    this.rows = all.filter(r => r.value) as { label: string; value: string }[];

    const files: { label: string; path: any }[] = [
      { label: 'Photo', path: p?.PhotoPath },
      { label: 'ID Card', path: p?.IdCardPath },
      { label: 'Authorisation Letter', path: p?.AuthLetterPath }
    ];
    this.docs = files
      .filter(f => v(f.path))
      .map(f => {
        const url = this.url(f.path);
        const ext = (String(f.path).split('?')[0].split('.').pop() || '').toLowerCase();
        return { label: f.label, url, isImage: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext), isPdf: ext === 'pdf' };
      });
  }

  private url(path: any): string {
    const s = (path ?? '').toString().trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    return `${environment.fileBaseUrl || ''}${s.startsWith('/') ? s : '/' + s}`;
  }

  private date(x: any): string | null {
    if (!x) return null;
    const d = new Date(x);
    if (isNaN(d.getTime())) return null;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  private headers(): HttpHeaders {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }
}
