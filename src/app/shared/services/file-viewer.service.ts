import { ApplicationRef, EnvironmentInjector, Inject, Injectable, PLATFORM_ID, createComponent, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface FileViewerState {
  open: boolean;
  loading: boolean;
  error: string;
  title: string;
  kind: 'image' | 'pdf' | 'video' | 'other';
  /** Object URL of the file (blob:) – lives only inside the popup, never in the address bar. */
  objectUrl: string;
  /** Used only when the file cannot be fetched as a blob: shown inside the popup, never opened in a tab. */
  fallbackUrl: string;
  downloadName: string;
  autoPrint: boolean;
}

const CLOSED: FileViewerState = {
  open: false, loading: false, error: '', title: '', kind: 'other',
  objectUrl: '', fallbackUrl: '', downloadName: '', autoPrint: false
};

/**
 * Opens images and PDFs inside the app (popup) instead of a new browser tab,
 * so no file path or URL is shown to the user. One <app-file-viewer> lives in app.component.html.
 *
 *   fileViewer.openPath(p.PhotoPath, 'Photo')                 // stored path or full URL
 *   fileViewer.openBlob(blob, 'Permit', { print: true })       // generated / downloaded PDF
 */
@Injectable({ providedIn: 'root' })
export class FileViewerService {
  readonly state = signal<FileViewerState>(CLOSED);

  /** Set by FileViewerComponent when it is on the page (app.component.html). */
  mounted = false;
  private mounting = false;

  constructor(private http: HttpClient, @Inject(PLATFORM_ID) private platformId: Object,
    private appRef: ApplicationRef, private injector: EnvironmentInjector) { }

  /**
   * Works even if <app-file-viewer> was not added to app.component.html:
   * the popup is created once and attached to <body>.
   */
  private ensureMounted(): void {
    if (this.mounted || this.mounting || !isPlatformBrowser(this.platformId)) return;
    this.mounting = true;
    import('../components/file-viewer.component').then(m => {
      if (this.mounted) return;
      const ref = createComponent(m.FileViewerComponent, { environmentInjector: this.injector });
      this.appRef.attachView(ref.hostView);
      document.body.appendChild(ref.location.nativeElement);
      ref.changeDetectorRef.detectChanges();
    }).finally(() => { this.mounting = false; });
  }

  /** A stored file path ("/uploads/images/x.jpg") or a full URL (API endpoint, static file). */
  openPath(pathOrUrl: string | null | undefined, title = 'Document', opts: { print?: boolean; downloadName?: string } = {}): void {
    const url = this.resolve(pathOrUrl);
    if (!url || !isPlatformBrowser(this.platformId)) return;
    this.reset({ open: true, loading: true, title, autoPrint: !!opts.print, downloadName: opts.downloadName || this.nameFrom(url, title) });

    this.http.get(url, { headers: this.headers(), responseType: 'blob' }).subscribe({
      next: blob => this.show(blob, this.kindFrom(url, blob.type)),
      error: () => {
        // e.g. a server without CORS for that folder: still show it inside the popup (images / PDF)
        const kind = this.kindFrom(url, '');
        if (kind === 'image' || kind === 'pdf') this.patch({ loading: false, kind, fallbackUrl: url });
        else this.patch({ loading: false, error: 'File could not be opened.' });
      }
    });
  }

  /** A file already in memory (generated PDF, signed PDF, downloaded blob). */
  openBlob(blob: Blob, title = 'Document', opts: { print?: boolean; downloadName?: string; type?: string } = {}): void {
    if (!blob || !isPlatformBrowser(this.platformId)) return;
    const typed = opts.type && blob.type !== opts.type ? new Blob([blob], { type: opts.type }) : blob;
    this.reset({ open: true, loading: true, title, autoPrint: !!opts.print, downloadName: opts.downloadName || `${title}.pdf` });
    this.show(typed, this.kindFrom('', typed.type || 'application/pdf'));
  }

  /** Base64 file content (old APIs that return the file as text). */
  openBase64(base64: string, title = 'Document', type = 'application/pdf', opts: { print?: boolean; downloadName?: string } = {}): void {
    try {
      const bytes = atob(base64);
      const arr = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
      this.openBlob(new Blob([arr], { type }), title, { ...opts, type });
    } catch {
      this.reset({ open: true, error: 'File could not be opened.', title });
    }
  }

  /** Save without opening a tab: the browser's download, file name only. */
  downloadBlob(blob: Blob, fileName: string): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fileName; a.style.display = 'none';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  /** Download a stored path / URL as a file (fetched with the login token; no tab, no URL shown). */
  downloadPath(pathOrUrl: string | null | undefined, fileName: string, onError?: () => void): void {
    const url = this.resolve(pathOrUrl);
    if (!url || !isPlatformBrowser(this.platformId)) return;
    this.http.get(url, { headers: this.headers(), responseType: 'blob' }).subscribe({
      next: blob => this.downloadBlob(blob, fileName),
      error: () => onError?.()
    });
  }

  close(): void {
    const s = this.state();
    if (s.objectUrl) setTimeout(() => URL.revokeObjectURL(s.objectUrl), 1000);
    this.state.set(CLOSED);
  }

  // ---------------------------------------------------------------- helpers

  private show(blob: Blob, kind: FileViewerState['kind']): void {
    const typed = kind === 'pdf' && blob.type !== 'application/pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob;
    this.patch({ loading: false, kind, objectUrl: URL.createObjectURL(typed) });
  }

  private reset(p: Partial<FileViewerState>): void {
    this.ensureMounted();
    const old = this.state();
    if (old.objectUrl) URL.revokeObjectURL(old.objectUrl);
    this.state.set({ ...CLOSED, ...p });
  }

  private patch(p: Partial<FileViewerState>): void { this.state.set({ ...this.state(), ...p }); }

  private resolve(p: string | null | undefined): string {
    const s = (p ?? '').toString().trim();
    if (!s) return '';
    if (/^(https?:|blob:|data:)/i.test(s)) return s;
    if (s.startsWith('assets/') || s.startsWith('./') || s.startsWith('../')) return s;
    return `${environment.fileBaseUrl || ''}${s.startsWith('/') ? s : '/' + s}`;
  }

  private kindFrom(url: string, mime: string): FileViewerState['kind'] {
    const m = (mime || '').toLowerCase();
    if (m.startsWith('image/')) return 'image';
    if (m.includes('pdf')) return 'pdf';
    if (m.startsWith('video/')) return 'video';
    const ext = (url.split('?')[0].split('.').pop() || '').toLowerCase();
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext)) return 'image';
    if (ext === 'pdf') return 'pdf';
    if (['mp4', 'webm', 'mov', 'ogg'].includes(ext)) return 'video';
    return /pdf|permit|signed/i.test(url) ? 'pdf' : 'other';
  }

  private nameFrom(url: string, title: string): string {
    const last = url.split('?')[0].split('/').pop() || '';
    const ext = last.includes('.') ? last.split('.').pop() : 'pdf';
    return `${title.replace(/[^\w\- ]+/g, '').trim() || 'document'}.${ext}`;
  }

  private headers(): HttpHeaders {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
  }
}
