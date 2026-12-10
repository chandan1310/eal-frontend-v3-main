import { ChangeDetectorRef, Component, Inject, OnDestroy, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { forkJoin, timeout } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../../../layout/sidebar/sidebar.component';
import { AuthPersonWorkflowService } from '../../auth-person/services/auth-person-workflow.service';
import { ToastService } from '../../../core/services/toast.service';
import { ApprovalWorkflowService } from '../services/approval-workflow.service';

interface LevelForm {
  LevelId: number;
  LevelName: string;
  Sequence: number | null;
  IsDistrictScoped: boolean;
  IsUnitScoped: boolean;
  LocalOnly: boolean;
}

/**
 * Approval Workflow – one simple screen:
 *  1. switch the workflow ON / OFF,
 *  2. list the levels in order (move up / down, add, rename, pause, delete),
 *  3. add / remove the users who work at each level, right in the level's row.
 * What each level does (assign labels / review / final + DSC + permit) follows from its position automatically.
 */
@Component({
  selector: 'app-approval-workflow-management',
  standalone: true,
  imports: [CommonModule, FormsModule, SidebarComponent],
  templateUrl: './approval-workflow-management.component.html',
  styleUrl: './approval-workflow-management.component.css'
})
export class ApprovalWorkflowManagementComponent implements OnInit, OnDestroy {
  loading = false;
  saving = false;
  accessDenied = '';

  config: any = null;
  levels: any[] = [];
  officers: any[] = [];
  allUsers: any[] = [];
  districts: Array<{ DistrictId: string; DistrictName: string }> = [];
  pendingByDistrict: Array<{ Position: number; DistrictId: string; RawDistrict?: string; Cnt: number }> = [];
  onlyGaps = false;
  cellAdd: Record<string, number | null> = {};
  minimumActiveLevels = 2;

  // which workflow is managed: FL/CL (supplier) or HB (Hotel/Bar – bar → district). Each has its own levels and users.
  private route = inject(ActivatedRoute);
  tab: 'FLCL' | 'HB' | 'AP' = 'FLCL';
  /** 3rd tab = Auth Person Workflow (its own API + tables: AuthPersonVerify*). */
  get isAP(): boolean { return this.tab === 'AP'; }
  private loadedTab: 'FLCL' | 'HB' = 'FLCL';
  /** FL / CL and AP tab → FL / CL request (AP tab loads its own data). */
  private keyOf(t: 'FLCL' | 'HB' | 'AP'): '' | 'HB' { return t === 'HB' ? 'HB' : ''; }

  // workflow switch
  workflowOn = false;
  userTypes: string[] = [];
  get knownUserTypes(): string[] { return this.tab === 'HB' ? ['HB'] : this.tab === 'AP' ? ['AUTHPERSON'] : ['FL', 'CL', 'District']; }

  // add / edit level
  showLevelForm = false;
  levelForm: LevelForm = this.emptyForm();

  // per-row helpers
  userToAdd: Record<number, number | null> = {};
  showNoOfficer: Record<number, boolean> = {};
  showPlants: Record<number, boolean> = {};   // officer line expanded (plant names shown)
  deleteConfirmId: number | null = null;
  deactivatePrompt: { level: any; pendingCount: number; moveToLevelId: number | null } | null = null;
  showInactive = false;

  constructor(
    private wf: ApprovalWorkflowService,
    private toast: ToastService,
    private cdr: ChangeDetectorRef,
    private apWf: AuthPersonWorkflowService,
    @Inject(PLATFORM_ID) private platformId: Object
  ) { }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;   // server render: no token – load in the browser only
    // FL / CL tab opens by default; ?tab=AP / ?tab=HB opens another
    const qt = (this.route.snapshot.queryParamMap.get('tab') || '').toUpperCase();
    this.tab = qt === 'AP' ? 'AP' : qt === 'HB' ? 'HB' : 'FLCL';
    this.wf.workflowKey = this.keyOf(this.tab);
    this.load();
    if (this.tab === 'AP') this.apLoad();
    this.wf.getMappableUsers().subscribe({
      next: (users) => { this.allUsers = users || []; this.cdr.detectChanges(); },
      error: () => { }
    });
  }

  ngOnDestroy(): void {
    this.wf.workflowKey = '';   // officer screens always see both workflows
    this.wf.clearContext();
  }

  /** Switch between the FL/CL and the Hotel/Bar workflow – same screen, own levels and users. */
  setTab(t: 'FLCL' | 'HB' | 'AP'): void {
    if (this.tab === t || this.saving) return;
    const fromAP = this.tab === 'AP';
    this.tab = t;
    if (t === 'AP') { this.apLoad(); return; }            // Auth Person Workflow has its own data
    if (fromAP && t === this.loadedTab && this.config) { this.wf.workflowKey = this.keyOf(t); this.cdr.detectChanges(); return; }
    this.wf.workflowKey = this.keyOf(t);
    this.config = null;
    this.levels = [];
    this.officers = [];
    this.districts = [];
    this.pendingByDistrict = [];
    this.cellAdd = {};
    this.showLevelForm = false;
    this.deleteConfirmId = null;
    this.deactivatePrompt = null;
    this.userToAdd = {};
    this.load();
  }

  load(): void {
    this.loading = true;
    this.accessDenied = '';
    this.loadedTab = this.tab === 'HB' ? 'HB' : 'FLCL';
    this.wf.workflowKey = this.keyOf(this.tab);
    this.wf.getConfig().pipe(timeout(20000)).subscribe({
      next: (res: any) => {
        this.config = res?.Config || null;
        this.levels = res?.Levels || [];
        this.officers = res?.Officers || [];
        this.bottlingUnits = res?.BottlingUnits || [];
        this.userUnits = res?.UserUnits || [];
        this.districts = res?.Districts || [];
        this.pendingByDistrict = res?.PendingByDistrict || [];
        this.minimumActiveLevels = res?.MinimumActiveLevels || 2;
        this.workflowOn = !!this.config?.IsActive;
        // HB tab always works on HB; the FL/CL tab never on HB (HB has its own workflow)
        this.userTypes = this.tab === 'HB'
          ? ['HB']
          : [...(this.config?.ApplicableUserTypes || [])].filter((t: string) => String(t).toUpperCase() !== 'HB');
        this.loading = false;
        this.accessDenied = '';
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.loading = false;
        this.accessDenied = err?.name === 'TimeoutError'
          ? 'The server did not answer. Check that the API is running, then open the page again.'
          : (err?.error?.message || 'Unable to load the approval workflow configuration.');
        this.cdr.detectChanges();
      }
    });
  }

  // ------------------------------------------------------------------ view helpers

  get activeLevels(): any[] {
    return this.levels.filter(l => l.IsActive).sort((a, b) => a.Sequence - b.Sequence);
  }

  get inactiveLevels(): any[] {
    return this.levels.filter(l => !l.IsActive);
  }

  get flowPreview(): string[] {
    return [...this.activeLevels.map(l => l.LevelName), 'Digital Sign', 'Generate Permit', 'Issued'];
  }

  get levelsWithoutUsers(): any[] {
    return this.activeLevels.filter(l => this.officersOf(l).length === 0);
  }

  get levelsWithoutUsersText(): string {
    return this.levelsWithoutUsers.map(l => l.LevelName).join(', ');
  }

  get canRemoveActiveLevel(): boolean {
    return this.activeLevels.length > this.minimumActiveLevels;
  }

  get userTypeOptions(): string[] {
    if (this.tab === 'HB') return ['HB'];
    if (this.tab === 'AP') return [];
    return Array.from(new Set([...this.knownUserTypes, ...(this.config?.ApplicableUserTypes || [])]))
      .filter(t => String(t).toUpperCase() !== 'HB');
  }

  /** REVIEW / FIRST (Assign Labels) / MIDDLE / FINAL – sent by the API; fallback for older APIs. */
  responsibilityOf(level: any): 'REVIEW' | 'FIRST' | 'MIDDLE' | 'FINAL' | null {
    if (!level?.IsActive) return null;
    if (level.Responsibility) return level.Responsibility;
    return level.IsFirst ? 'FIRST' : level.IsFinal ? 'FINAL' : 'MIDDLE';
  }

  /** Levels that can give the final power for a single application: the last level + levels with Final authority. */
  get finalGiverNames(): string {
    const names = this.activeLevels.filter(l => l.IsFinal || l.HasFinalPower).map(l => l.LevelName);
    return names.length ? names.join(' / ') : 'the last level';
  }

  /** This level assigns the labels (Section work). Levels before it only Accept / answer queries. */
  makeLabelLevel(level: any): void {
    this.saving = true;
    this.wf.setLabelLevel(Number(level.LevelId)).subscribe({
      next: (res: any) => this.done(res, `${level.LevelName} now assigns the labels.`),
      error: (err) => { this.fail(err, 'Unable to change the Assign Labels level.'); this.load(); }
    });
  }

  officersOf(level: any): any[] {
    return this.officers.filter(o => Number(o.LevelId) === Number(level.LevelId));
  }

  private levelNameOfUser(userId: number): string | null {
    const o = this.officers.find(x => x.Source === 'Mapping' && Number(x.UserId) === Number(userId));
    if (!o) return null;
    return this.levels.find(l => Number(l.LevelId) === Number(o.LevelId))?.LevelName || null;
  }

  /** Department users that can be added to this level (supplier / licensee logins are hidden). */
  candidatesFor(level: any): Array<{ userId: number; label: string; disabled?: boolean }> {
    const here = new Set(this.officersOf(level).map(o => Number(o.UserId)));
    return this.allUsers
      .filter(u => !u.IsSupplierLogin && !here.has(Number(u.UserId)))
      .sort((a, b) => String(a.Username || '').localeCompare(String(b.Username || '')))
      .map(u => {
        const name = String(u.FullName || '').trim();
        const uname = String(u.Username || '').trim();
        const other = this.levelNameOfUser(u.UserId);
        const dist = this.districtNameOf(u);
        const noDistrict = !!level?.IsDistrictScoped && !this.districtKeyOf(u);
        return {
          userId: Number(u.UserId),
          disabled: noDistrict,
          label: `${name && name.toLowerCase() !== uname.toLowerCase() ? name + ' (' + uname + ')' : uname}`
            + `${u.RoleName ? ' — ' + u.RoleName : ''}`
            + `${dist ? ' · ' + dist : (level?.IsDistrictScoped ? ' · no district' : '')}`
            + `${other ? '  [now in ' + other + ']' : ''}`
        };
      })
      // district-scoped level: users with a district first, users without one at the end (cannot be added)
      .sort((a, b) => Number(a.disabled) - Number(b.disabled));
  }

  // ------------------------------------------------------------------ district coverage (district-scoped levels)

  /** UserMaster.District may hold the id ("28") or the name ("Raipur"); the API resolves both to DistrictId. */
  districtKeyOf(x: any): string {
    return String(x?.DistrictId ?? x?.District ?? '').trim();
  }

  districtNameOf(x: any): string {
    if (x?.DistrictName) return String(x.DistrictName).trim();
    const k = this.districtKeyOf(x);
    if (!k) return '';
    return this.districts.find(d => this.sameKey(d.DistrictId, k) || this.sameKey(d.DistrictName, k))?.DistrictName || k;
  }

  private sameKey(a: any, b: any): boolean {
    return String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase() && String(a ?? '').trim() !== '';
  }

  private inDistrict(x: any, d: { DistrictId: string; DistrictName: string }): boolean {
    const k = this.districtKeyOf(x);
    return !!k && (this.sameKey(k, d.DistrictId) || this.sameKey(k, d.DistrictName));
  }

  get districtLevels(): any[] {
    return this.activeLevels.filter(l => l.IsDistrictScoped);
  }

  /** One row per district: who covers each district-scoped level there, and how many applications wait. */
  get allCoverageRows(): Array<{ d: any; cells: Array<{ level: any; users: any[]; pending: number }>; gaps: number; stuck: number; pending: number }> {
    const lvls = this.districtLevels;
    if (!lvls.length) return [];
    const rows = this.districts.map(d => {
      const cells = lvls.map(l => {
        const pos = this.activeLevels.findIndex(a => a.LevelId === l.LevelId) + 1;
        const pending = this.pendingByDistrict
          .filter(p => Number(p.Position) === pos && (this.sameKey(p.DistrictId, d.DistrictId) || this.sameKey(p.RawDistrict, d.DistrictName)))
          .reduce((n, p) => n + Number(p.Cnt || 0), 0);
        return { level: l, users: this.officersOf(l).filter(o => this.inDistrict(o, d)), pending };
      });
      return {
        d,
        cells,
        gaps: cells.filter(c => !c.users.length).length,
        stuck: cells.filter(c => !c.users.length && c.pending > 0).reduce((n, c) => n + c.pending, 0),
        pending: cells.reduce((n, c) => n + c.pending, 0)
      };
    });
    // districts with stuck applications first, then districts with gaps, then the rest (alphabetical)
    rows.sort((a, b) => (b.stuck > 0 ? 1 : 0) - (a.stuck > 0 ? 1 : 0) || (b.gaps > 0 ? 1 : 0) - (a.gaps > 0 ? 1 : 0)
      || String(a.d.DistrictName).localeCompare(String(b.d.DistrictName)));
    return rows;
  }

  get coverageRows() {
    const rows = this.allCoverageRows;
    return this.onlyGaps ? rows.filter(r => r.gaps > 0) : rows;
  }

  get coverageSummary(): { districts: number; full: number; gaps: number; stuck: number } {
    const all = this.allCoverageRows;
    return {
      districts: all.length,
      full: all.filter(r => !r.gaps).length,
      gaps: all.filter(r => r.gaps).length,
      stuck: all.reduce((n, r) => n + r.stuck, 0)
    };
  }

  /** Officers of a district-scoped level whose District is empty / unknown – they would see nothing. */
  officersWithoutDistrict(level: any): any[] {
    if (!level?.IsDistrictScoped) return [];
    return this.officersOf(level).filter(o => !this.districtKeyOf(o));
  }

  /** Users of this district that can be added to this level straight from the coverage table. */
  districtCandidates(level: any, d: any): Array<{ userId: number; label: string }> {
    const here = new Set(this.officersOf(level).map(o => Number(o.UserId)));
    return this.allUsers
      .filter(u => !u.IsSupplierLogin && !here.has(Number(u.UserId)) && this.inDistrict(u, d))
      .sort((a, b) => String(a.Username || '').localeCompare(String(b.Username || '')))
      .map(u => {
        const name = String(u.FullName || '').trim();
        const uname = String(u.Username || '').trim();
        const other = this.levelNameOfUser(u.UserId);
        return {
          userId: Number(u.UserId),
          label: `${name && name.toLowerCase() !== uname.toLowerCase() ? name + ' (' + uname + ')' : uname}`
            + `${u.RoleName ? ' — ' + u.RoleName : ''}${other ? ' [now in ' + other + ']' : ''}`
        };
      });
  }

  cellKey(level: any, d: any): string { return `${level.LevelId}_${d.DistrictId}`; }

  addUserToCell(level: any, d: any): void {
    const key = this.cellKey(level, d);
    const userId = this.cellAdd[key];
    if (!userId) return;
    this.saving = true;
    this.wf.saveMapping(Number(level.LevelId), Number(userId)).subscribe({
      next: (res: any) => { this.cellAdd[key] = null; this.done(res, 'User added.'); },
      error: (err) => this.fail(err, 'Unable to add the user.')
    });
  }

  // ------------------------------------------------------------------ workflow ON / OFF

  toggleUserType(t: string, checked: boolean): void {
    const set = new Set(this.userTypes);
    checked ? set.add(t) : set.delete(t);
    this.userTypes = Array.from(set);
  }

  get settingsChanged(): boolean {
    const saved = (this.tab === 'HB' ? ['HB'] : this.tab === 'AP' ? ['AUTHPERSON'] : [...(this.config?.ApplicableUserTypes || [])].filter((t: string) => String(t).toUpperCase() !== 'HB')).sort().join(',');
    return this.workflowOn !== !!this.config?.IsActive || [...this.userTypes].sort().join(',') !== saved;
  }

  saveWorkflowSettings(): void {
    if (!this.userTypes.length) {
      this.toast.show('Select at least one application type (FL / CL).', { class: 'danger' });
      return;
    }
    if (this.workflowOn && this.levelsWithoutUsers.length) {
      this.toast.show(`Add a user to: ${this.levelsWithoutUsersText} before switching the workflow ON.`, { class: 'danger' });
      return;
    }
    if (this.workflowOn && this.districtLevels.length) {
      const s = this.coverageSummary;
      if (s.gaps) {
        this.toast.show(`Note: ${s.gaps} district(s) still have a level without a user – their applications will wait there. See “District coverage”.`, { class: 'warning' });
      }
    }
    this.saving = true;
    this.wf.saveConfig({
      WorkflowName: this.config?.WorkflowName,
      ApplicableUserTypes: this.userTypes.join(','),
      IsActive: this.workflowOn
    }).subscribe({
      next: (res: any) => this.done(res, 'Saved.'),
      error: (err) => { this.workflowOn = !!this.config?.IsActive; this.fail(err, 'Unable to save.'); }
    });
  }

  // ------------------------------------------------------------------ bottling plants (Distilleries Office)
  bottlingUnits: Array<{ UnitId: number; UnitName: string }> = [];
  userUnits: Array<{ UserId: number; UnitId: number }> = [];

  unitsOfUser(userId: number): number[] {
    return this.userUnits.filter(x => Number(x.UserId) === Number(userId)).map(x => Number(x.UnitId));
  }

  hasUnit(userId: number, unitId: number): boolean {
    return this.unitsOfUser(userId).includes(Number(unitId));
  }

  /** Tick / untick a plant for an officer – saved at once. */
  toggleUnit(o: any, unitId: number, on: boolean): void {
    const uid = Number(o.UserId);
    const next = new Set(this.unitsOfUser(uid));
    if (on) next.add(Number(unitId)); else next.delete(Number(unitId));
    this.saving = true;
    this.wf.saveUserUnits(uid, Array.from(next)).subscribe({
      next: (res: any) => this.done(res, 'Bottling plants saved.'),
      error: (err) => { this.fail(err, 'Unable to save the bottling plants.'); this.load(); }
    });
  }

  // ------------------------------------------------------------------ Distilleries Office: officer + plant in one step

  unitName(unitId: number): string {
    return this.bottlingUnits.find(u => Number(u.UnitId) === Number(unitId))?.UnitName || ('Plant ' + unitId);
  }

  /** Plants for the "+ plant" dropdown of one officer, grouped FL / CL / other (his own plants left out). */
  plantGroups(level: any, o: any): Array<{ label: string; items: Array<{ UnitId: number; text: string }> }> {
    const mine = new Set(this.unitsOfUser(Number(o.UserId)));
    const fl: any[] = [], cl: any[] = [], other: any[] = [];
    for (const u of this.bottlingUnits as any[]) {
      if (mine.has(Number(u.UnitId))) continue;
      const ownerId = this.plantOfficerId(level, u.UnitId);
      const owner = ownerId ? this.officersOf(level).find(x => Number(x.UserId) === ownerId) : null;
      const item = { UnitId: Number(u.UnitId), text: `${u.UnitName}${owner ? ' (now: ' + (owner.FullName || owner.Username) + ')' : ''}` };
      if (u.HasFL) fl.push(item);
      if (u.HasCL) cl.push(item);
      if (!u.HasFL && !u.HasCL) other.push(item);
    }
    return [{ label: 'FL plants', items: fl }, { label: 'CL plants', items: cl }, { label: 'Other plants', items: other }]
      .filter(g => g.items.length);
  }

  /** Give a plant to the officer – the plant leaves its previous officer (one plant = one officer). */
  givePlant(level: any, o: any, unitId: any): void {
    const uid = Number(o?.UserId || 0), unit = Number(unitId || 0);
    if (!uid || !unit) return;
    const calls = this.officersOf(level)
      .filter((x, i, arr) => arr.findIndex(y => Number(y.UserId) === Number(x.UserId)) === i)
      .filter(x => Number(x.UserId) !== uid && this.hasUnit(Number(x.UserId), unit))
      .map(x => this.wf.saveUserUnits(Number(x.UserId), this.unitsOfUser(Number(x.UserId)).filter(v => v !== unit)));
    const mine = new Set(this.unitsOfUser(uid)); mine.add(unit);
    calls.push(this.wf.saveUserUnits(uid, Array.from(mine)));
    this.saving = true;
    forkJoin(calls).subscribe({
      next: () => this.done(null, `${this.unitName(unit)} given to ${o.FullName || o.Username}.`),
      error: (err) => { this.fail(err, 'Unable to save the bottling plant.'); this.load(); }
    });
  }

  removePlant(o: any, unitId: number): void {
    const uid = Number(o.UserId);
    this.saving = true;
    this.wf.saveUserUnits(uid, this.unitsOfUser(uid).filter(x => x !== Number(unitId))).subscribe({
      next: () => this.done(null, `${this.unitName(unitId)} removed from ${o.FullName || o.Username}.`),
      error: (err) => { this.fail(err, 'Unable to save the bottling plant.'); this.load(); }
    });
  }

  /** Officer currently looking after a plant at this level (first ticked officer), or null. */
  plantOfficerId(level: any, unitId: number): number | null {
    const o = this.officersOf(level).find(x => this.hasUnit(Number(x.UserId), unitId));
    return o ? Number(o.UserId) : null;
  }

  /** More than one officer ticked for the same plant (old data) – shown as a warning. */
  plantOfficerCount(level: any, unitId: number): number {
    return this.officersOf(level).filter(x => this.hasUnit(Number(x.UserId), unitId)).length;
  }

  /** One plant = one officer: give the plant to the chosen officer and take it away from the others of this level. */
  setPlantOfficer(level: any, unitId: number, userId: any): void {
    const target = userId === null || userId === undefined || userId === '' ? null : Number(userId);
    const calls = this.officersOf(level)
      .filter((o, i, arr) => arr.findIndex(x => Number(x.UserId) === Number(o.UserId)) === i)
      .map(o => {
        const uid = Number(o.UserId);
        const has = this.hasUnit(uid, unitId);
        const want = uid === target;
        if (has === want) return null;
        const next = new Set(this.unitsOfUser(uid));
        if (want) next.add(Number(unitId)); else next.delete(Number(unitId));
        return this.wf.saveUserUnits(uid, Array.from(next));
      })
      .filter(x => !!x);
    if (!calls.length) return;
    this.saving = true;
    forkJoin(calls as any[]).subscribe({
      next: () => this.done(null, 'Bottling plant officer saved.'),
      error: (err) => { this.fail(err, 'Unable to save the bottling plant officer.'); this.load(); }
    });
  }

  /** Plants that no officer of this level looks after – their applications would wait. */
  unitsWithoutOfficer(level: any): string[] {
    const ids = new Set(this.officersOf(level).flatMap(o => this.unitsOfUser(Number(o.UserId))));
    return this.bottlingUnits.filter(u => !ids.has(Number(u.UnitId))).map(u => u.UnitName);
  }

  // ------------------------------------------------------------------ levels

  private emptyForm(): LevelForm {
    return { LevelId: 0, LevelName: '', Sequence: null, IsDistrictScoped: false, IsUnitScoped: false, LocalOnly: false };
  }

  positionOptions(): number[] {
    const editingActive = !!this.levelForm.LevelId && !!this.levels.find(l => l.LevelId === this.levelForm.LevelId && l.IsActive);
    const n = this.activeLevels.length + (editingActive ? 0 : 1);
    return Array.from({ length: Math.max(n, 1) }, (_, i) => i + 1);
  }

  openAddLevel(): void {
    this.levelForm = { ...this.emptyForm(), Sequence: this.activeLevels.length + 1 };
    this.showLevelForm = true;
  }

  openEditLevel(level: any): void {
    this.levelForm = {
      LevelId: level.LevelId,
      LevelName: level.LevelName,
      Sequence: level.IsActive ? level.Sequence : null,
      IsDistrictScoped: !!level.IsDistrictScoped,
      IsUnitScoped: !!level.IsUnitScoped,
      LocalOnly: !!level.LocalOnly
    };
    this.showLevelForm = true;
  }

  saveLevel(): void {
    const f = this.levelForm;
    if (!f.LevelName?.trim()) {
      this.toast.show('Enter the level name.', { class: 'danger' });
      return;
    }
    const existing = this.levels.find(l => l.LevelId === f.LevelId);
    const payload = {
      LevelName: f.LevelName.trim(),
      LevelCode: existing?.LevelCode || null,        // unchanged; generated from the name for new levels
      Sequence: f.Sequence ? Number(f.Sequence) : null,
      RoleId: existing?.RoleId ?? null,              // role links are not edited here any more – users are added per level
      IsDistrictScoped: f.IsDistrictScoped,
      IsUnitScoped: f.IsUnitScoped,
      LocalOnly: f.LocalOnly,
      IsActive: existing ? !!existing.IsActive : true
    };
    this.saving = true;
    const call$ = f.LevelId ? this.wf.updateLevel(f.LevelId, payload) : this.wf.createLevel(payload);
    call$.subscribe({
      next: (res: any) => { this.showLevelForm = false; this.done(res, 'Level saved.'); },
      error: (err) => this.fail(err, 'Unable to save the level.')
    });
  }

  /** Move a level up / down – saved immediately. */
  move(level: any, delta: number): void {
    const ids = this.activeLevels.map(l => Number(l.LevelId));
    const i = ids.indexOf(Number(level.LevelId));
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.saving = true;
    this.wf.reorderLevels(ids).subscribe({
      next: (res: any) => this.done(res, 'Order updated.'),
      error: (err) => this.fail(err, 'Unable to change the order.')
    });
  }

  requestDeactivate(level: any): void {
    this.deactivatePrompt = null;
    this.saving = true;
    this.wf.deactivateLevel(level.LevelId).subscribe({
      next: (res: any) => this.done(res, 'Level paused.'),
      error: (err) => {
        this.saving = false;
        if (err?.status === 409 && err?.error?.data?.PendingCount) {
          this.deactivatePrompt = { level, pendingCount: err.error.data.PendingCount, moveToLevelId: null };
          this.cdr.detectChanges();
          return;
        }
        this.fail(err, 'Unable to pause the level.');
      }
    });
  }

  moveTargets(level: any): any[] {
    return this.activeLevels.filter(l => l.LevelId !== level?.LevelId);
  }

  confirmDeactivateWithMove(): void {
    const p = this.deactivatePrompt;
    if (!p?.moveToLevelId) {
      this.toast.show('Choose where the pending applications should go.', { class: 'danger' });
      return;
    }
    this.saving = true;
    this.wf.deactivateLevel(p.level.LevelId, Number(p.moveToLevelId)).subscribe({
      next: (res: any) => { this.deactivatePrompt = null; this.done(res, 'Level paused.'); },
      error: (err) => this.fail(err, 'Unable to pause the level.')
    });
  }

  activate(level: any): void {
    this.saving = true;
    this.wf.activateLevel(level.LevelId).subscribe({
      next: (res: any) => this.done(res, 'Level activated.'),
      error: (err) => this.fail(err, 'Unable to activate the level.')
    });
  }

  confirmDelete(level: any): void {
    this.saving = true;
    this.wf.deleteLevel(level.LevelId).subscribe({
      next: (res: any) => { this.deleteConfirmId = null; this.done(res, 'Level deleted.'); },
      error: (err) => { this.deleteConfirmId = null; this.fail(err, 'Unable to delete the level.'); }
    });
  }

  // ------------------------------------------------------------------ final authority

  nextLevelName(level: any): string {
    const i = this.activeLevels.findIndex((x: any) => x.LevelId === level.LevelId);
    return i >= 0 && i < this.activeLevels.length - 1 ? this.activeLevels[i + 1].LevelName : 'next level';
  }

  toggleFinalAuthority(level: any, enabled: boolean): void {
    this.saving = true;
    this.wf.setFinalAuthority(Number(level.LevelId), enabled).subscribe({
      next: (res: any) => this.done(res, enabled ? 'Final authority given.' : 'Final authority removed.'),
      error: (err) => { this.fail(err, 'Unable to change final authority.'); this.load(); }
    });
  }

  // ------------------------------------------------------------------ users per level

  addUser(level: any): void {
    const userId = this.userToAdd[level.LevelId];
    if (!userId) return;
    if (level.IsDistrictScoped) {
      const u = this.allUsers.find(x => Number(x.UserId) === Number(userId));
      if (u && !this.districtKeyOf(u)) {
        this.toast.show(`${u.FullName || u.Username} has no District set. ${level.LevelName} works per district – set the user's District in User Master first.`, { class: 'danger' });
        return;
      }
    }
    this.saving = true;
    this.wf.saveMapping(Number(level.LevelId), Number(userId)).subscribe({
      next: (res: any) => { this.userToAdd[level.LevelId] = null; this.done(res, 'User added.'); },
      error: (err) => this.fail(err, 'Unable to add the user.')
    });
  }

  removeUser(officer: any): void {
    if (!officer?.MappingId) return;
    this.saving = true;
    this.wf.toggleMapping(Number(officer.MappingId)).subscribe({   // active → inactive = removed from the level
      next: () => this.done({ message: `${officer.FullName || officer.Username} removed from the level.` }, 'User removed.'),
      error: (err) => this.fail(err, 'Unable to remove the user.')
    });
  }

  // ------------------------------------------------------------------ common

  private done(res: any, fallback: string): void {
    this.saving = false;
    this.toast.show(res?.message || fallback, { class: 'success' });
    this.wf.clearContext();
    this.load();
  }

  private fail(err: any, fallback: string): void {
    this.saving = false;
    this.toast.show(err?.error?.message || fallback, { class: 'danger' });
    this.cdr.detectChanges();
  }

  // =====================================================================================
  // Tab 3: Auth Person Workflow – ON/OFF, levels in order, users per level
  // (was the separate "Auth Person Workflow" menu / component)
  // =====================================================================================
  apCfg: any = null;
  apLoading = false;
  apSaving = false;
  apNewLevelName = '';
  apAddUserSel: { [levelId: number]: number | null } = {};
  apEditId: number | null = null;
  apEditName = '';
  apShowPaused = false;

  get apActiveLevels(): any[] { return (this.apCfg?.Levels || []).filter((l: any) => l.IsActive).sort((a: any, b: any) => a.Position - b.Position); }
  get apPausedLevels(): any[] { return (this.apCfg?.Levels || []).filter((l: any) => !l.IsActive); }

  apUsersNotIn(level: any): any[] {
    const ids = new Set((level.Users || []).map((u: any) => u.UserId));
    return (this.apCfg?.AllUsers || []).filter((u: any) => !ids.has(u.UserId));
  }

  /** "CHANDAN DEWANGAN – ADO (Officer)": login name shown too, because two users can have the same full name. */
  apUserLabel(u: any): string {
    const full = (u.FullName || '').trim();
    const login = (u.Username || '').trim();
    const name = full && login && full.toLowerCase() !== login.toLowerCase() ? `${full} – ${login}` : (full || login);
    return `${name}${u.RoleName ? ' (' + u.RoleName + ')' : ''}`;
  }

  apLoad(): void {
    this.apLoading = true;
    this.apWf.config().subscribe({
      next: (c) => { this.apCfg = c; this.apLoading = false; this.cdr.detectChanges(); },
      error: (err) => { this.apLoading = false; this.toast.show(err?.error?.message || 'Could not load.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  private apRun(obs: any, ok?: string): void {
    this.apSaving = true;
    obs.subscribe({
      next: (res: any) => { this.apSaving = false; this.toast.show(res?.message || ok || 'Saved.', { class: 'success' }); this.apLoad(); },
      error: (err: any) => { this.apSaving = false; this.toast.show(err?.error?.message || 'Could not save.', { class: 'danger' }); this.apLoad(); }
    });
  }

  apToggleEnabled(on: boolean): void { this.apRun(this.apWf.enable(on)); }

  apAddLevel(): void {
    const n = this.apNewLevelName.trim();
    if (!n) return;
    this.apNewLevelName = '';
    this.apRun(this.apWf.addLevel(n));
  }

  apStartEdit(l: any): void { this.apEditId = l.LevelId; this.apEditName = l.LevelName; }
  apSaveEdit(l: any): void {
    const n = this.apEditName.trim();
    this.apEditId = null;
    if (n && n !== l.LevelName) this.apRun(this.apWf.renameLevel(l.LevelId, n));
  }

  apMove(l: any, dir: -1 | 1): void {
    const list = this.apActiveLevels.map(x => x.LevelId);
    const i = list.indexOf(l.LevelId), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.apRun(this.apWf.reorder(list), 'Order saved.');
  }

  apToggleLevel(l: any): void {
    if (l.IsActive && !confirm(`Pause level "${l.LevelName}"?`)) return;
    this.apRun(this.apWf.toggleLevel(l.LevelId));
  }

  apDeleteLevel(l: any): void {
    if (!confirm(`Delete level "${l.LevelName}"?`)) return;
    this.apRun(this.apWf.deleteLevel(l.LevelId));
  }

  apAddUser(l: any): void {
    const uid = Number(this.apAddUserSel[l.LevelId] || 0);
    if (!uid) { this.toast.show('Select a user first.', { class: 'danger' }); return; }
    this.apAddUserSel[l.LevelId] = null;
    this.apRun(this.apWf.addUser(l.LevelId, uid));
  }

  apRemoveUser(u: any): void { this.apRun(this.apWf.removeUser(u.MapId)); }
}
