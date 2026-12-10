import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import { environment } from '../../../../environments/environment';
import { FileViewerService } from '../../../shared/services/file-viewer.service';
import { ToastService } from '../../../core/services/toast.service';

(pdfMake as any).vfs = (pdfFonts as any).pdfMake ? (pdfFonts as any).pdfMake.vfs : (pdfFonts as any).vfs;

/** Data of one gate pass (GET api/GatePass/{appId}, Database/041). */
export interface GatePassData {
  AppId: number;
  GatePassNo: string; GatePassDate?: string; GatePassBy?: string; HandoverDate?: string;
  PermitNo?: string; PermitDate?: string; SignedBy?: string; SignedDate?: string;
  ApplicationNo?: string; ApplicationDate?: string; FinancialYear?: string; UserType?: string;
  CompanyName?: string; Address?: string; District?: string; Pin?: string; PlantName?: string;
  ModeOfTransport?: string; Route?: string;
  AuthPersonName?: string; AuthPersonPhone?: string; AuthPersonAddress?: string;
  Labels: { EalType: string; Quantity: number; Ranges: { BoxNo?: string; Start: number; End: number; Quantity: number }[] }[];
  TotalLabels: number;
}

/**
 * Gate Pass document: preview / print / PDF. Issued when the gate keeper verifies the receiving OTP.
 * Colour layout that still prints / photocopies cleanly (light tints, thin lines).
 */
@Injectable({ providedIn: 'root' })
export class GatePassService {
  private readonly base = `${environment.apiBaseUrl}/GatePass`;
  private readonly dp = new DatePipe('en-US');

  constructor(private http: HttpClient, private fileViewer: FileViewerService, private toast: ToastService,
              @Inject(PLATFORM_ID) private platformId: Object) { }

  private opts() {
    const token = isPlatformBrowser(this.platformId) ? (sessionStorage.getItem('auth_token') || '') : '';
    return { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) };
  }

  /** mode: preview (in-app viewer), print, or download as PDF. */
  open(appId: number, mode: 'preview' | 'print' | 'download'): void {
    this.http.get<GatePassData>(`${this.base}/${appId}`, this.opts()).subscribe({
      next: (d) => {
        const doc = pdfMake.createPdf(this.build(d));
        const file = `GatePass_${String(d.GatePassNo || appId).replace(/\//g, '_')}.pdf`;
        if (mode === 'download') { doc.download(file); return; }
        doc.getBlob((blob: Blob) => this.fileViewer.openBlob(blob, `Gate Pass ${d.GatePassNo}`, {
          type: 'application/pdf', print: mode === 'print', downloadName: file
        }));
      },
      error: (err) => this.toast.show(err?.error?.message || 'Gate pass could not be loaded.', { class: 'danger' })
    });
  }

  /** Permit + Gate Pass in ONE PDF: the API puts the permit document first, then this gate pass. */
  openWithPermit(appId: number, mode: 'preview' | 'print' | 'download'): void {
    this.http.get<GatePassData>(`${this.base}/${appId}`, this.opts()).subscribe({
      next: (d) => pdfMake.createPdf(this.build(d)).getBlob((gp: Blob) => {
        const form = new FormData();
        form.append('gatePass', new File([gp], 'gatepass.pdf', { type: 'application/pdf' }));
        this.http.post(`${this.base}/${appId}/with-permit`, form, { ...this.opts(), responseType: 'blob' }).subscribe({
          next: (blob: Blob) => {
            const file = `Permit_GatePass_${String(d.GatePassNo || appId).replace(/\//g, '_')}.pdf`;
            const pdf = new Blob([blob], { type: 'application/pdf' });
            if (mode === 'download') {
              const url = URL.createObjectURL(pdf);
              const a = document.createElement('a'); a.href = url; a.download = file;
              document.body.appendChild(a); a.click(); document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 2000);
              return;
            }
            this.fileViewer.openBlob(pdf, `Permit + Gate Pass ${d.GatePassNo}`, { type: 'application/pdf', print: mode === 'print', downloadName: file });
          },
          error: async (err) => {
            let msg = 'Permit + Gate Pass could not be prepared.';
            try { msg = JSON.parse(await (err?.error as Blob).text())?.message || msg; } catch { /* keep default */ }
            this.toast.show(msg, { class: 'danger' });
          }
        });
      }),
      error: (err) => this.toast.show(err?.error?.message || 'Gate pass could not be loaded.', { class: 'danger' })
    });
  }

  // ------------------------------------------------------------------ document
  private dt(v?: string | null): string { return (v && this.dp.transform(v, 'dd/MM/yyyy, hh:mm a')) || '-'; }
  private d(v?: string | null): string { return (v && this.dp.transform(v, 'dd/MM/yyyy')) || '-'; }
  private n(v: any): string { return v === null || v === undefined || v === '' ? '-' : Number(v).toLocaleString('en-IN'); }
  private t(v: any): string { return v === null || v === undefined || String(v).trim() === '' ? '-' : String(v); }

  /**
   * Gate pass in colour, but print / photocopy friendly: one navy header band, light tints and thin lines,
   * no heavy colour blocks. Gate Pass No + Date & Time, company, labels handed over, QR "Scan to verify".
   */
  private build(g: GatePassData): any {
    const NAVY = '#1e3a8a', RED = '#b91c1c', LINE = '#94a3b8', TINT = '#eff6ff', SOFT = '#f8fafc';
    const line = { hLineWidth: () => 0.7, vLineWidth: () => 0.7, hLineColor: () => LINE, vLineColor: () => LINE };
    const kv = (rows: [string, string][]) => ({
      table: { widths: [80, '*'], body: rows.map(([k, v]) => [{ text: k, style: 'k' }, { text: v, style: 'v' }]) },
      layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingTop: () => 2, paddingBottom: () => 2, paddingLeft: () => 0 }
    });

    // labels table
    const labelRows: any[] = [[
      { text: 'EAL Type', style: 'th' }, { text: 'Box No', style: 'th' },
      { text: 'From No', style: 'th' }, { text: 'To No', style: 'th' }, { text: 'Quantity', style: 'th', alignment: 'right' }
    ]];
    let zebra = false;
    (g.Labels || []).forEach(l => (l.Ranges?.length ? l.Ranges : [{ BoxNo: '', Start: 0, End: 0, Quantity: l.Quantity }]).forEach((r, i) => {
      const fill = zebra ? SOFT : null; zebra = !zebra;
      labelRows.push([
        { text: i === 0 ? l.EalType : '', bold: true, fillColor: fill }, { text: this.t(r.BoxNo), fillColor: fill },
        { text: r.Start ? String(r.Start) : '-', fillColor: fill }, { text: r.End ? String(r.End) : '-', fillColor: fill },
        { text: this.n(r.Quantity), alignment: 'right', fillColor: fill }
      ]);
    }));
    if (labelRows.length === 1) labelRows.push([{ text: 'No label details found.', colSpan: 5, alignment: 'center' }, {}, {}, {}, {}]);
    labelRows.push([
      { text: 'TOTAL LABELS', colSpan: 4, bold: true, alignment: 'right', color: NAVY, fillColor: TINT }, {}, {}, {},
      { text: this.n(g.TotalLabels), bold: true, alignment: 'right', fontSize: 10, color: NAVY, fillColor: TINT }
    ]);

    const company = this.t(g.CompanyName);
    // QR: only Company, Gate Pass No and Date & Time, one per line, plain ASCII – a dash "–" or the
    // narrow space the date pipe puts before AM/PM turns into junk characters in scanner apps
    const ascii = (v: string) => v.replace(/[\u2013\u2014]/g, '-').replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ')
      .replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
    // short text = fewer, bigger squares = faster scan (also from a screen); 24-hour time, no AM/PM
    const qrDate = (g.GatePassDate && this.dp.transform(g.GatePassDate, 'dd/MM/yyyy HH:mm')) || '-';
    const qrText = [
      `Company: ${ascii(company)}`,
      `Gate Pass No: ${ascii(this.t(g.GatePassNo))}`,
      `Date & Time: ${ascii(qrDate)}`
    ].join('\n');

    return {
      pageSize: 'A4',
      pageMargins: [32, 26, 32, 34],
      footer: (page: number, pages: number) => ({
        columns: [
          { text: 'System generated gate pass – check the Gate Pass No before the labels leave the premises.', fontSize: 7, color: '#475569' },
          { text: `Page ${page} of ${pages}`, fontSize: 7, color: '#475569', alignment: 'right', width: 60 }
        ],
        margin: [32, 10, 32, 0]
      }),
      content: [
        // ---- header band
        {
          table: {
            widths: ['*', 'auto'],
            body: [[
              { stack: [
                  { text: 'CHHATTISGARH STATE EXCISE DEPARTMENT', fontSize: 12.5, bold: true, color: '#ffffff' },
                  { text: 'Excise Adhesive Labels (EAL)', fontSize: 8.5, color: '#dbeafe', margin: [0, 2, 0, 0] }
                ], fillColor: NAVY, margin: [10, 8, 4, 8] },
              { text: 'GATE PASS', fontSize: 20, bold: true, color: '#ffffff', fillColor: NAVY, alignment: 'right', margin: [4, 9, 10, 8] }
            ]]
          },
          layout: 'noBorders', margin: [0, 0, 0, 10]
        },

        // ---- company
        {
          table: {
            widths: ['*'],
            body: [[{ stack: [
              { text: 'COMPANY', style: 'cap' },
              { text: company, fontSize: 14, bold: true, color: NAVY, margin: [0, 3, 0, 0] }
            ], margin: [10, 7, 10, 7] }]]
          },
          layout: line, margin: [0, 0, 0, 8]
        },

        // ---- number / date-time
        {
          table: {
            widths: ['*', '*'],
            body: [[
              { stack: [{ text: 'GATE PASS NO', style: 'cap' }, { text: this.t(g.GatePassNo), fontSize: 16, bold: true, color: RED, margin: [0, 3, 0, 0] }],
                fillColor: TINT, margin: [10, 7, 10, 7] },
              { stack: [{ text: 'GATE PASS DATE & TIME', style: 'cap' }, { text: this.dt(g.GatePassDate), fontSize: 14, bold: true, color: '#0f172a', margin: [0, 4, 0, 0] }],
                fillColor: TINT, margin: [10, 7, 10, 7] }
            ]]
          },
          layout: line, margin: [0, 0, 0, 14]
        },

        // ---- labels
        { text: 'LABELS HANDED OVER', style: 'section' },
        {
          table: { headerRows: 1, widths: ['30%', '14%', '19%', '19%', '18%'], body: labelRows },
          layout: { ...line, paddingTop: () => 4, paddingBottom: () => 4 },
          margin: [0, 0, 0, 18]
        },

        // ---- QR verification
        {
          table: {
            widths: [160, '*'],
            body: [[
              // eccLevel M: ~15% may be cut / blurred and it still reads, while the code stays coarse (H makes it
              // much denser and harder to read from a screen); a white border (quiet zone) helps the camera lock on
              { qr: qrText, fit: 150, eccLevel: 'M', alignment: 'center', margin: [0, 8, 0, 8] },
              { stack: [
                  { text: 'SCAN TO VERIFY', fontSize: 11, bold: true, color: NAVY, margin: [0, 0, 0, 8] },
                  kv([
                    ['Company', company],
                    ['Gate Pass No', this.t(g.GatePassNo)],
                    ['Date & Time', this.dt(g.GatePassDate)]
                  ])
                ], margin: [10, 10, 8, 8] }
            ]]
          },
          layout: line,
          unbreakable: true
        }
      ],
      styles: {
        cap: { fontSize: 7.5, bold: true, color: '#475569' },
        section: { fontSize: 9.5, bold: true, color: NAVY, margin: [0, 0, 0, 5] },
        k: { fontSize: 9, bold: true, color: '#334155' },
        v: { fontSize: 9, color: '#0f172a' },
        th: { fontSize: 9, bold: true, color: NAVY, fillColor: TINT }
      },
      defaultStyle: { fontSize: 9, color: '#0f172a' }
    };
  }
}
