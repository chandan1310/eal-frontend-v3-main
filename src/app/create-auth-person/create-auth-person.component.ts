import { FileViewerService } from '../shared/file-viewer.service';
import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

import { StockService } from '../services/stock.service';
import { ToastService } from '../services/toast.service';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { environment } from '../../environments/environment';
import { ApvHistoryRow, ApvPerson, AuthPersonWorkflowService } from '../services/auth-person-workflow.service';

@Component({
  selector: 'app-create-auth-person',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, SidebarComponent],
  templateUrl: './create-auth-person.component.html',
  styles: [`
/* verification requests */
.apr-row { border: 1px solid #e3e8f0; border-left: 4px solid #3b82f6; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; background: #fff; }
.apr-row.ret { border-left-color: #f59e0b; background: #fffbeb; }
.apr-row.rej { border-left-color: #ef4444; background: #fef2f2; }
.apr-steps { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 0; }
.apr-step { font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 12px; background: #eef1f6; color: #64748b; }
.apr-step.s-done { background: #dcfce7; color: #15803d; }
.apr-step.s-current { background: #e0e7ff; color: #4338ca; }
.apr-step.s-returned { background: #fef3c7; color: #92400e; }
.apr-step.s-rejected { background: #fee2e2; color: #b91c1c; }
.apr-bar { width: 16px; height: 2px; background: #cbd5e1; margin: 0 4px; }
.apr-hist { background: #f8fafc; border-radius: 8px; padding: 6px 10px; }
.apr-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.45); z-index: 1060; }
.apr-modal { position: fixed; top: 5vh; left: 50%; transform: translateX(-50%); width: min(760px, 94vw); max-height: 90vh; background: #fff;
  border-radius: 14px; z-index: 1070; display: flex; flex-direction: column; box-shadow: 0 20px 50px rgba(15,23,42,.25); overflow: hidden; }
`]
})
export class CreateAuthPersonComponent implements OnInit {
  @ViewChild('fileInput') fileInput!: ElementRef;
  @ViewChild('idFileInput') idFileInput!: ElementRef;
  @ViewChild('authLetterInput') authLetterInput!: ElementRef;
  @ViewChild('deactivateModal') deactivateModal!: ElementRef;

  authForm!: FormGroup;
  selectedFile: File | null = null;
  selectedIdFile: File | null = null;
  selectedAuthFile: File | null = null;

  designationsList = ['Recipient', 'Authorized', 'Employee'];
  idCardTypesList = ['Voter ID', 'PAN Card', 'Driving License', 'Government ID Card'];
  isSubmitting = false;
  authPersons: any[] = [];
  deactivatedPersons: any[] = [];
  isLimitReached = false;

  // Deactivation Modal Properties
  showDeactivateModal: boolean = false;
  deactivationRemark: string = '';
  selectedPersonIdToDeactivate: number | null = null;

  constructor(
    private fb: FormBuilder,
    private stockService: StockService,
    private toastService: ToastService,
    public fileViewer: FileViewerService,
    private apvWf: AuthPersonWorkflowService
  ) { }

  // ------------------------------------------------------------------ verification requests (workflow)
  requests: ApvPerson[] = [];
  requestLevels: { LevelId: number; LevelName: string }[] = [];
  requestHistory: { [id: number]: ApvHistoryRow[] } = {};
  historyOpenId: number | null = null;

  // resubmit (after Return)
  resubmitFor: ApvPerson | null = null;
  rs: any = {};
  rsFiles: { photo?: File; id?: File; letter?: File } = {};
  rsBusy = false;

  loadRequests(): void {
    this.apvWf.myRequests().subscribe({
      next: (res) => { this.requests = res?.Items || []; this.requestLevels = res?.Levels || []; },
      error: () => { this.requests = []; }
    });
  }

  /** Stepper for a request: done / current / returned / rejected / upcoming per level. */
  stepsFor(p: ApvPerson): { name: string; state: string }[] {
    const idx = this.requestLevels.findIndex(l => l.LevelId === p.CurrentLevelId);
    return this.requestLevels.map((l, i) => ({
      name: l.LevelName,
      state: i < idx ? 'done'
        : i === idx ? (p.VerificationStatus === 3 ? 'returned' : p.VerificationStatus === 2 ? 'rejected' : 'current')
        : 'upcoming'
    }));
  }

  requestStatusText(p: ApvPerson): string {
    if (p.VerificationStatus === 3) return `Returned${p.CurrentLevelName ? ' by ' + p.CurrentLevelName : ''}`;
    if (p.VerificationStatus === 2) return 'Rejected';
    return p.CurrentLevelName ? `Pending at ${p.CurrentLevelName}` : 'Pending verification';
  }

  toggleRequestHistory(p: ApvPerson): void {
    this.historyOpenId = this.historyOpenId === p.AuthPersonId ? null : p.AuthPersonId;
    if (this.historyOpenId && !this.requestHistory[p.AuthPersonId]) {
      this.apvWf.history(p.AuthPersonId).subscribe({
        next: (h) => this.requestHistory[p.AuthPersonId] = h?.Items || [],
        error: () => this.requestHistory[p.AuthPersonId] = []
      });
    }
  }

  historyLabel(code: string): string {
    return ({ SUBMITTED: 'Submitted', RESUBMITTED: 'Resubmitted', VERIFIED: 'Verified', SENT_BACK: 'Sent back for re-check', RETURNED: 'Returned to you', REJECTED: 'Rejected' } as any)[code] || code;
  }

  openResubmit(p: ApvPerson): void {
    this.resubmitFor = p;
    this.rs = {
      AuthPersonName: p.AuthPersonName, AuthPersonMobile: p.AuthPersonMobile, AuthPersonAddress: p.AuthPersonAddress,
      AlternateMobile: p.AlternateMobile || '',
      PersonName: p.PersonName, Designation: p.Designation, IdCardType: p.IdCardType, Remarks: ''
    };
    this.rsFiles = {};
  }

  async onRsFile(kind: 'photo' | 'id' | 'letter', ev: any): Promise<void> {
    if (kind === 'photo') { const f: File | undefined = ev?.target?.files?.[0]; if (f) this.rsFiles.photo = f; return; }
    const f = await this.pickDscFile(ev, kind, kind === 'id' ? 'ID Card Document' : 'Authorization Letter / Company Document');
    if (f) this.rsFiles[kind] = f; else delete this.rsFiles[kind];
  }

  submitResubmit(): void {
    const p = this.resubmitFor;
    if (!p) return;
    if (!/^[0-9]{10}$/.test(String(this.rs.AuthPersonMobile || ''))) {
      this.toastService.show('Enter a valid 10 digit mobile number.', { class: 'danger' });
      return;
    }
    const alt = String(this.rs.AlternateMobile || '').trim();
    if (alt && (!/^[0-9]{10}$/.test(alt) || alt === String(this.rs.AuthPersonMobile))) {
      this.toastService.show('Alternate number must be 10 digits and different from the mobile number.', { class: 'danger' });
      return;
    }
    const fd = new FormData();
    ['AuthPersonName', 'AuthPersonMobile', 'AlternateMobile', 'AuthPersonAddress', 'PersonName', 'Designation', 'IdCardType', 'Remarks']
      .forEach(k => fd.append(k, this.rs[k] ?? ''));
    if (this.rsFiles.photo) fd.append('Photo', this.rsFiles.photo);
    if (this.rsFiles.id) fd.append('IdCardFile', this.rsFiles.id);
    if (this.rsFiles.letter) fd.append('AuthLetterFile', this.rsFiles.letter);
    this.rsBusy = true;
    this.apvWf.resubmit(p.AuthPersonId, fd).subscribe({
      next: (res: any) => {
        this.rsBusy = false; this.resubmitFor = null;
        delete this.requestHistory[p.AuthPersonId];
        this.toastService.show(res?.message || 'Resubmitted.', { class: 'success' });
        this.loadRequests();
      },
      error: (err) => { this.rsBusy = false; this.toastService.show(err?.error?.message || 'Could not resubmit.', { class: 'danger' }); }
    });
  }

  /** District dropdown – DistrictMaster (api/get/districts). */
  districtList: string[] = [];
  private loadDistricts(): void {
    this.stockService.getDistricts().subscribe({
      next: (rows: any) => {
        const names = (Array.isArray(rows) ? rows : [])
          .map((d: any) => String(d?.dist_name ?? d?.Dist_Name ?? d ?? '').trim())
          .filter((n: string) => n !== '');
        this.districtList = Array.from(new Set<string>(names)).sort((a, b) => a.localeCompare(b));
      },
      error: () => { this.districtList = []; }
    });
  }

  ngOnInit(): void {
    this.authForm = this.fb.group({
      authPersonName: ['', [Validators.required, Validators.pattern('^[a-zA-Z ]*$')]],
      authPersonMobile: ['', [Validators.required, Validators.pattern('^[0-9]{10}$')]],
      alternateMobile: ['', [Validators.pattern('^[0-9]{10}$')]],          // optional second number
      authPersonAddress: ['', Validators.required],                    // house no. / street / area
      city: ['', [Validators.required, Validators.maxLength(100)]],
      district: ['', Validators.required],
      pinCode: ['', [Validators.required, Validators.pattern('^[1-9][0-9]{5}$')]],
      addressDeclaration: [false, Validators.requiredTrue],
      personName: ['', [Validators.required, Validators.pattern('^[a-zA-Z ]*$')]],
      designation: ['', Validators.required],
      idCardType: ['', Validators.required],
      idCardFile: [null, Validators.required],
      photo: [null, Validators.required],
      authLetterFile: [null, Validators.required]
    }, {
      validators: (g: any) => {
        const m = String(g.get('authPersonMobile')?.value || '').trim();
        const a = String(g.get('alternateMobile')?.value || '').trim();
        return a && m && a === m ? { sameMobile: true } : null;
      }
    });

    this.loadDistricts();
    this.loadAuthPersons();
    this.loadDeactivatedPersons();
    this.loadRequests();
  }

  loadAuthPersons(): void {
    const supplierId = Number(sessionStorage.getItem('SupplierId') || 0);

    this.stockService.getAuthPersons(supplierId).subscribe({
      next: (data: any[]) => {
        const rawList = data || [];
        this.authPersons = rawList.filter((item, index, self) =>
          index === self.findIndex(t => t.AuthPersonId === item.AuthPersonId)
        );
        this.isLimitReached = this.authPersons.length >= 3;
      },
      error: (err) => console.error(err)
    });
  }

  loadDeactivatedPersons(): void {
    const supplierId = sessionStorage.getItem('SupplierId') || '0';
    this.stockService.getDeactivatedAuthPersons(parseInt(supplierId, 10)).subscribe({
      next: (data: any[]) => {
        const rawList = data || [];
        this.deactivatedPersons = rawList.filter((item, index, self) => {
          return index === self.findIndex(t => t.AuthPersonId === item.AuthPersonId);
        });
      },
      error: (err) => console.error('Error loading deactivated list:', err)
    });
  }

  getFileUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path;
    }
    const baseDomain = environment.fileBaseUrl || '';
    return `${baseDomain}${path}`;
  }

  onFileChange(event: any): void {
    if (event.target.files.length > 0) {
      const file = event.target.files[0];
      if (!file.type.startsWith('image/')) {
        this.toastService.show('Only JPG/PNG images are allowed for Person Image!', { class: 'danger' });
        return;
      }
      if (file.size > 1024 * 1024) {
        this.toastService.show('Person Image size cannot exceed 1MB!', { class: 'danger' });
        return;
      }
      this.selectedFile = file;
      this.authForm.patchValue({ photo: file });
      this.authForm.get('photo')?.updateValueAndValidity();
    }
  }

  /** ID card / authorization letter: only a DSC-signed PDF (the API checks the signature again). */
  dscInfo: { id?: string; letter?: string } = {};

  private async isDscSignedPdf(file: File): Promise<boolean> {
    if (!/\.pdf$/i.test(file.name)) return false;
    const text = await file.text();                       // a signed PDF has a signature dictionary + byte range
    return /\/ByteRange\s*\[/.test(text) && /\/Type\s*\/Sig\b/.test(text);
  }

  private async pickDscFile(event: any, kind: 'id' | 'letter', label: string): Promise<File | null> {
    const input = event?.target as HTMLInputElement;
    const file: File | undefined = input?.files?.[0];
    this.dscInfo[kind] = undefined;
    if (!file) return null;
    let msg = '';
    if (!/\.pdf$/i.test(file.name)) msg = `${label} must be a DSC-signed PDF (JPG / PNG cannot be digitally signed).`;
    else if (file.size > 10 * 1024 * 1024) msg = `${label} cannot exceed 10MB.`;
    else if (!(await this.isDscSignedPdf(file))) msg = `${label} is not DSC signed. Sign the PDF with your DSC and upload again.`;
    if (msg) {
      this.toastService.show(msg, { class: 'danger' });
      if (input) input.value = '';
      return null;
    }
    this.dscInfo[kind] = 'DSC signed PDF';
    return file;
  }

  async onIdFileChange(event: any): Promise<void> {
    const file = await this.pickDscFile(event, 'id', 'ID Card Document');
    this.selectedIdFile = file as any;
    this.authForm.patchValue({ idCardFile: file });
    this.authForm.get('idCardFile')?.updateValueAndValidity();
  }

  async onAuthLetterChange(event: any): Promise<void> {
    const file = await this.pickDscFile(event, 'letter', 'Authorization Letter / Company Document');
    this.selectedAuthFile = file as any;
    this.authForm.patchValue({ authLetterFile: file });
    this.authForm.get('authLetterFile')?.updateValueAndValidity();
  }

  onSubmit(): void {
    if (this.isLimitReached) {
      this.toastService.show('Maximum limit of 3 active authorized persons reached!', { class: 'danger' });
      return;
    }

    this.authForm.markAllAsTouched();
    if (this.authForm.invalid || !this.selectedFile || !this.selectedIdFile || !this.selectedAuthFile) return;

    this.isSubmitting = true;
    const formData = new FormData();
    formData.append('SupplierId', sessionStorage.getItem('SupplierId') || '0');
    formData.append('AuthPersonName', this.authForm.get('authPersonName')?.value);
    formData.append('AuthPersonMobile', this.authForm.get('authPersonMobile')?.value);
    // full address for every screen + the parts separately (Database/038)
    const street = String(this.authForm.get('authPersonAddress')?.value || '').trim();
    const city = String(this.authForm.get('city')?.value || '').trim();
    const district = String(this.authForm.get('district')?.value || '').trim();
    const pin = String(this.authForm.get('pinCode')?.value || '').trim();
    formData.append('AuthPersonAddress', `${street}, ${city}, Distt. ${district} - ${pin}`);
    formData.append('City', city);
    formData.append('District', district);
    formData.append('PinCode', pin);
    formData.append('AddressDeclaration', this.authForm.get('addressDeclaration')?.value ? 'true' : 'false');
    formData.append('PersonName', this.authForm.get('personName')?.value);   // Father's name
    formData.append('AlternateMobile', (this.authForm.get('alternateMobile')?.value || '').trim());
    formData.append('Designation', this.authForm.get('designation')?.value);
    formData.append('IdCardType', this.authForm.get('idCardType')?.value);
    formData.append('IdCardFile', this.selectedIdFile);
    formData.append('Photo', this.selectedFile);
    formData.append('AuthLetterFile', this.selectedAuthFile);

    this.stockService.addAuthPerson(formData).subscribe({
      next: () => {
        this.toastService.show('Saved successfully! Sent for verification.', { class: 'success' });
        this.resetForm();
        this.loadAuthPersons();
        this.loadDeactivatedPersons();
        this.loadRequests();
      },
      error: (err) => {
        this.isSubmitting = false;
        this.toastService.show(err.error?.message || 'Save failed!', { class: 'danger' });
      }
    });
  }

  deactivatePerson(id: number): void {
    this.selectedPersonIdToDeactivate = id;
    this.deactivationRemark = '';
    this.showDeactivateModal = true;
  }

  closeDeactivateModal(): void {
    this.showDeactivateModal = false;
    this.selectedPersonIdToDeactivate = null;
    this.deactivationRemark = '';
  }

  confirmDeactivation(): void {
    if (!this.deactivationRemark || !this.deactivationRemark.trim()) {
      this.toastService.show('Deactivation remark is required!', { class: 'danger' });
      return;
    }

    if (this.selectedPersonIdToDeactivate === null) return;

    this.stockService.deactivateAuthPerson(this.selectedPersonIdToDeactivate, this.deactivationRemark.trim()).subscribe({
      next: () => {
        this.toastService.show('Deactivated successfully!', { class: 'success' });
        this.closeDeactivateModal();
        this.loadAuthPersons();
        this.loadDeactivatedPersons();
      },
      error: (err) => {
        this.toastService.show(err.error?.message || 'Deactivation failed!', { class: 'danger' });
      }
    });
  }

  activatePerson(id: number): void {
    if (this.authPersons.length >= 3) {
      this.toastService.show('Maximum limit reached. Cannot activate.', { class: 'danger' });
      return;
    }
    if (confirm('Are you sure you want to activate this record?')) {
      this.stockService.activateAuthPerson(id).subscribe({
        next: () => {
          this.toastService.show('Activated successfully!', { class: 'success' });
          this.loadAuthPersons();
          this.loadDeactivatedPersons();
        },
        error: (err) => this.toastService.show(err.error?.message || 'Activation failed!', { class: 'danger' })
      });
    }
  }

  resetForm(): void {
    this.authForm.reset({ designation: '', idCardType: '', district: '', addressDeclaration: false });
    this.dscInfo = {};
    this.selectedFile = null;
    this.selectedIdFile = null;
    this.selectedAuthFile = null;
    this.isSubmitting = false;
    if (this.fileInput?.nativeElement) this.fileInput.nativeElement.value = '';
    if (this.idFileInput?.nativeElement) this.idFileInput.nativeElement.value = '';
    if (this.authLetterInput?.nativeElement) this.authLetterInput.nativeElement.value = '';
  }
}