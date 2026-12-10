import { Component, ElementRef, HostListener, ViewChild, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { FileViewerService } from '../services/file-viewer.service';

/** The one popup that shows images / PDFs for the whole app (placed in app.component.html). */
@Component({
  selector: 'app-file-viewer',
  standalone: true,
  imports: [CommonModule],
  template: `
  @if (s().open) {
  <div class="fv-backdrop" (click)="close()">
    <div class="fv-modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
      <div class="fv-head">
        <span class="fv-title"><i class="fa" [class.fa-file-pdf-o]="s().kind === 'pdf'" [class.fa-picture-o]="s().kind === 'image'"
          [class.fa-file-o]="s().kind !== 'pdf' && s().kind !== 'image'"></i> {{ s().title }}</span>
        <div class="fv-actions">
          @if (!s().loading && !s().error && s().objectUrl) {
            <button type="button" class="fv-btn" (click)="download()"><i class="fa fa-download"></i> Download</button>
          }
          @if (!s().loading && !s().error && (s().kind === 'pdf' || s().kind === 'image')) {
            <button type="button" class="fv-btn" (click)="print()"><i class="fa fa-print"></i> Print</button>
          }
          <button type="button" class="fv-x" (click)="close()" aria-label="Close">&times;</button>
        </div>
      </div>

      <div class="fv-body">
        @if (s().loading) {
          <div class="fv-msg"><i class="fa fa-spinner fa-spin"></i> Loading...</div>
        } @else if (s().error) {
          <div class="fv-msg fv-err">{{ s().error }}</div>
        } @else if (s().kind === 'image') {
          <img class="fv-img" [src]="src()" [alt]="s().title">
        } @else if (s().kind === 'pdf') {
          <iframe #frame class="fv-frame" [src]="safeSrc()" [title]="s().title" (load)="onFrameLoad()"></iframe>
        } @else if (s().kind === 'video') {
          <video class="fv-img" [src]="src()" controls></video>
        } @else {
          <div class="fv-msg">This file type cannot be previewed. Use Download.</div>
        }
      </div>
    </div>
  </div>
  }
  `,
  styles: [`
    .fv-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,.55); z-index: 2000;
      display: flex; align-items: center; justify-content: center; padding: 16px; }
    .fv-modal { background: #fff; border-radius: 8px; width: 100%; max-width: 1000px; height: 90vh;
      display: flex; flex-direction: column; box-shadow: 0 10px 40px rgba(0,0,0,.3); }
    .fv-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 14px;
      border-bottom: 1px solid #dee2e6; }
    .fv-title { font-weight: 600; color: #1e3a6e; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fv-title .fa { margin-right: 6px; }
    .fv-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .fv-btn { border: 1px solid #ced4da; background: #fff; border-radius: 6px; padding: 4px 12px; font-size: 14px; cursor: pointer; }
    .fv-btn:hover { background: #f1f5fb; }
    .fv-btn .fa { margin-right: 4px; }
    .fv-x { border: 0; background: transparent; font-size: 26px; line-height: 1; color: #6c757d; cursor: pointer; padding: 0 4px; }
    .fv-body { flex: 1; min-height: 0; background: #f1f3f5; display: flex; align-items: center; justify-content: center; overflow: auto; }
    .fv-img { max-width: 100%; max-height: 100%; object-fit: contain; }
    .fv-frame { width: 100%; height: 100%; border: 0; background: #fff; }
    .fv-msg { color: #6c757d; padding: 24px; }
    .fv-err { color: #dc3545; }
  `]
})
export class FileViewerComponent {
  @ViewChild('frame') frame?: ElementRef<HTMLIFrameElement>;

  readonly s = computed(() => this.viewer.state());
  readonly src = computed(() => this.s().objectUrl || this.s().fallbackUrl);
  readonly safeSrc = computed<SafeResourceUrl>(() => this.sanitizer.bypassSecurityTrustResourceUrl(this.src()));
  private printedFor = '';

  constructor(private viewer: FileViewerService, private sanitizer: DomSanitizer) { viewer.mounted = true; }

  @HostListener('document:keydown.escape')
  onEsc(): void { if (this.s().open) this.close(); }

  close(): void { this.viewer.close(); }

  onFrameLoad(): void {
    // "Print" buttons elsewhere open the viewer with autoPrint: print once the PDF has loaded
    if (this.s().autoPrint && this.printedFor !== this.src()) {
      this.printedFor = this.src();
      setTimeout(() => this.print(), 400);
    }
  }

  async download(): Promise<void> {
    const url = this.s().objectUrl;
    if (!url) return;
    const blob = await fetch(url).then(r => r.blob());
    this.viewer.downloadBlob(blob, this.s().downloadName || 'document');
  }

  print(): void {
    if (this.s().kind === 'pdf') {
      try { this.frame?.nativeElement.contentWindow?.focus(); this.frame?.nativeElement.contentWindow?.print(); } catch { }
      return;
    }
    // image: print from a hidden frame so nothing opens in a new tab
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(f);
    const doc = f.contentWindow!.document;
    doc.open();
    doc.write(`<html><body style="margin:0;display:flex;justify-content:center"><img src="${this.src()}" style="max-width:100%"></body></html>`);
    doc.close();
    const img = doc.querySelector('img')!;
    const go = () => { f.contentWindow!.focus(); f.contentWindow!.print(); setTimeout(() => f.remove(), 1000); };
    if (img.complete) go(); else img.onload = go;
  }
}
