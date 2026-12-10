import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FileViewerService } from '../services/file-viewer.service';

/** A file stored with a query / reply (Database/040). */
export interface QueryFile { AttachmentId?: number; FileName: string; Path: string; Kind: 'image' | 'pdf' | 'doc' | 'video' | string; SizeBytes?: number; }

const IMG = ['.jpg', '.jpeg', '.png'], DOC = ['.pdf', '.doc', '.docx', '.xls', '.xlsx'], VID = ['.mp4', '.webm', '.mov', '.3gp'];
export const QUERY_FILE_ACCEPT = [...IMG, ...DOC, ...VID].join(',');
export const QUERY_MAX_FILES = 5;

function ext(name: string): string { const i = name.lastIndexOf('.'); return i < 0 ? '' : name.slice(i).toLowerCase(); }
export function sizeText(b?: number): string {
  const n = Number(b || 0);
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}
/** Same rules as the API: letter / document / image ≤ 10 MB, video ≤ 50 MB, max 5 files. */
export function checkQueryFile(f: File): string {
  const e = ext(f.name), video = VID.includes(e);
  if (!video && !IMG.includes(e) && !DOC.includes(e)) return `"${f.name}" is not allowed. Use PDF, Word, Excel, JPG, PNG or video.`;
  if (f.size > (video ? 50 : 10) * 1048576) return `"${f.name}" is larger than ${video ? 50 : 10} MB.`;
  return '';
}

/** Pick letters / documents / images / videos to send with a reply. */
@Component({
  selector: 'app-attach-picker',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="qa-picker">
      <div class="qa-buttons">
        @for (o of options; track o.key) {
        <label class="qa-add" [class.disabled]="disabled || files.length >= max">
          <i class="fa me-1" [ngClass]="o.icon"></i> {{ o.label }}
          <input type="file" multiple [accept]="o.accept" [disabled]="disabled || files.length >= max" (change)="pick($event)" hidden>
        </label>
        }
      </div>
      <div class="qa-hint">Document / letter (PDF, Word, Excel) and image (JPG, PNG) up to 10 MB · video (MP4, WEBM, MOV) up to 50 MB · max {{ max }} files · {{ files.length }}/{{ max }} attached</div>
      @if (error) { <div class="qa-error">{{ error }}</div> }
      @if (files.length) {
      <div class="qa-chosen">
        @for (f of files; track $index; let i = $index) {
        <span class="qa-chip"><i class="fa" [ngClass]="iconOf(f.name)"></i> {{ f.name }} <small>({{ size(f.size) }})</small>
          <button type="button" (click)="remove(i)" [disabled]="disabled" title="Remove">&times;</button></span>
        }
      </div>
      }
    </div>`,
  styles: [`
    .qa-picker { margin-top: 8px; }
    .qa-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
    .qa-add { display: inline-flex; align-items: center; border: 1px dashed #6366f1; color: #4338ca; background: #eef2ff; border-radius: 8px; padding: 5px 12px; font-size: 13px; font-weight: 600; cursor: pointer; margin: 0; }
    .qa-add:hover { background: #e0e7ff; }
    .qa-add.disabled { opacity: .5; cursor: not-allowed; }
    .qa-hint { font-size: 12px; color: #475569; margin-top: 6px; }
    .qa-error { color: #b91c1c; font-size: 12px; margin-top: 4px; }
    .qa-chosen { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .qa-chip { display: inline-flex; align-items: center; gap: 5px; background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 2px 6px 2px 10px; font-size: 12px; color: #111827; }
    .qa-chip small { color: #64748b; }
    .qa-chip button { border: 0; background: transparent; color: #b91c1c; font-weight: 700; padding: 0 3px; }
  `]
})
export class AttachPickerComponent {
  @Input() files: File[] = [];
  @Output() filesChange = new EventEmitter<File[]>();
  @Input() disabled = false;
  max = QUERY_MAX_FILES;
  accept = QUERY_FILE_ACCEPT;
  /** One button per kind of file; each opens the file chooser with only that kind. Several files can be picked at once. */
  options = [
    { key: 'doc', label: 'Upload Document', icon: 'fa-file-text-o', accept: DOC.join(',') },
    { key: 'image', label: 'Upload Image', icon: 'fa-file-image-o', accept: IMG.join(',') },
    { key: 'video', label: 'Upload Video', icon: 'fa-file-video-o', accept: VID.join(',') }
  ];
  error = '';
  size = sizeText;

  iconOf(name: string): string {
    const e = ext(name);
    return IMG.includes(e) ? 'fa-file-image-o' : VID.includes(e) ? 'fa-file-video-o' : e === '.pdf' ? 'fa-file-pdf-o' : 'fa-file-text-o';
  }

  pick(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const picked = Array.from(input.files || []);
    input.value = '';
    this.error = '';
    const next = [...this.files];
    for (const f of picked) {
      const err = checkQueryFile(f);
      if (err) { this.error = err; continue; }
      if (next.length >= this.max) { this.error = `Maximum ${this.max} files.`; break; }
      if (!next.some(x => x.name === f.name && x.size === f.size)) next.push(f);
    }
    this.files = next;
    this.filesChange.emit(next);
  }

  remove(i: number): void {
    const next = this.files.filter((_, k) => k !== i);
    this.files = next;
    this.filesChange.emit(next);
  }
}

/** Show stored files: image / PDF / video open in the in-app viewer, Word / Excel download. */
@Component({
  selector: 'app-attach-list',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (files?.length) {
    <div class="qa-list">
      @for (f of files; track $index) {
      <button type="button" class="qa-file" (click)="open(f)" [title]="f.Kind === 'doc' ? 'Download' : 'Open'">
        <i class="fa" [ngClass]="icon(f.Kind)"></i> {{ f.FileName }} <small>{{ size(f.SizeBytes) }}</small>
      </button>
      }
    </div>
    }`,
  styles: [`
    .qa-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .qa-file { display: inline-flex; align-items: center; gap: 5px; border: 1px solid #c7d2fe; background: #eef2ff; color: #3730a3; border-radius: 14px; padding: 2px 10px; font-size: 12px; font-weight: 600; }
    .qa-file small { color: #6366f1; font-weight: 400; }
    .qa-file:hover { background: #e0e7ff; }
  `]
})
export class AttachListComponent {
  @Input() files: QueryFile[] | null | undefined = [];
  size = sizeText;
  constructor(private viewer: FileViewerService) { }
  icon(k: string): string { return k === 'image' ? 'fa-file-image-o' : k === 'video' ? 'fa-file-video-o' : k === 'pdf' ? 'fa-file-pdf-o' : 'fa-file-text-o'; }
  open(f: QueryFile): void {
    if (f.Kind === 'doc') this.viewer.downloadPath(f.Path, f.FileName);
    else this.viewer.openPath(f.Path, f.FileName, { downloadName: f.FileName });
  }
}
