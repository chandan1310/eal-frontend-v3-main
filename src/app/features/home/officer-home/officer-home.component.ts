import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { inject as injectApv } from '@angular/core';
import { AuthPersonWorkflowService } from '../../auth-person/services/auth-person-workflow.service';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ApprovalWorkflowService, WorkflowLevelInfo, WorkflowTab } from '../../approval/services/approval-workflow.service';

interface TypeCount { type: string; label: string; count: number; }
interface Tile { key: 'pending' | 'approved' | 'query'; label: string; icon: string; css: string; count: number | null; openTab: WorkflowTab; byType: TypeCount[]; }
interface LevelBlock { level: WorkflowLevelInfo; tiles: Tile[]; }

/**
 * Home page of an approval-workflow officer (Section, ADO, DEO, Addl. Comm., District ...).
 * Three numbers per level – Pending, Approved, Query – taken from the same queue as Check Demand Raise.
 */
@Component({
  selector: 'app-officer-home',
  standalone: true,
  imports: [CommonModule],
  template: `
  <div class="oh-head">
    <h2>My Dashboard</h2>
    <div class="oh-user">User Profile: <strong>{{ userName }}</strong> | Active FY {{ fy }}</div>
  </div>

  @if (!blocks.length) {
    <section class="oh-card">
      <div class="oh-empty">
        <i class="fa fa-info-circle"></i>
        You are not mapped to any approval level yet. Ask the Admin to map your user in <b>Approval Workflow</b>.
      </div>
    </section>
  }

  @if (apv.length && !blocks.length) {
    <section class="oh-card">
      <div class="oh-card-head"><i class="fa fa-id-card"></i> Auth Person Verification</div>
      <div class="oh-tiles">
        @for (a of apv; track a.levelId) {
          <div class="oh-tile oh-apv" (click)="openVerify()">
            <i class="fa fa-id-card"></i>
            <div class="oh-tile-text">
              <label>Auth Person – {{ a.levelName }}</label>
              <div class="oh-count">{{ a.count === null ? '…' : a.count }}</div>
              @if (!apvEnabled) { <span class="oh-off">Workflow OFF</span> }
            </div>
          </div>
        }
      </div>
    </section>
  }

  @for (b of blocks; track b.level.LevelId) {
    <section class="oh-card">
      <div class="oh-card-head"><i class="fa fa-sitemap"></i> {{ b.level.LevelName }}</div>
      <div class="oh-tiles" [class.four]="apvFor(b).length > 0">
        @for (t of b.tiles; track t.key) {
          <div class="oh-tile {{ t.css }}" (click)="open(b.level, t.openTab, firstType(t))">
            <i class="fa {{ t.icon }}"></i>
            <div class="oh-tile-text">
              <label>{{ t.label }}</label>
              <div class="oh-count">{{ t.count === null ? '…' : t.count }}</div>
              @if (t.byType.length) {
                <div class="oh-types">
                  @for (x of t.byType; track x.type) {
                    <span class="oh-type" (click)="$event.stopPropagation(); open(b.level, t.openTab, x.type)"
                      [title]="'Open ' + x.label">{{ x.type }} {{ x.count }}</span>
                  }
                </div>
              }
            </div>
          </div>
        }
        @for (a of apvFor(b); track a.levelId) {
          <div class="oh-tile oh-apv" (click)="openVerify()" title="Open Verify Auth Persons">
            <i class="fa fa-id-card"></i>
            <div class="oh-tile-text">
              <label>Auth Person{{ apv.length > 1 ? ' – ' + a.levelName : '' }}</label>
              <div class="oh-count">{{ a.count === null ? '…' : a.count }}</div>
              @if (!apvEnabled) { <span class="oh-off">Workflow OFF</span> } @else { <span class="oh-sub">pending verification</span> }
            </div>
          </div>
        }
      </div>
    </section>
  }
  `,
  styles: [`
    :host { display: block; }
    .oh-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;
      background: #fff; border-radius: 16px; padding: 18px 28px; margin-bottom: 20px; box-shadow: 0 2px 10px rgba(0,0,0,.04); }
    .oh-head h2 { margin: 0; font-size: 24px; font-weight: 700; color: #1a1a1a; }
    .oh-user { color: #333; }
    .oh-card { background: #fff; border-radius: 16px; margin-bottom: 20px; box-shadow: 0 2px 10px rgba(0,0,0,.04); overflow: hidden; }
    .oh-card-head { padding: 14px 24px; background: linear-gradient(90deg, #1b3a6b, #24508f); color: #fff; font-weight: 700; }
    .oh-card-head .fa { margin-right: 6px; }
    .oh-empty { padding: 22px 24px; color: #555; }
    .oh-empty .fa { color: #2f5bd3; margin-right: 6px; }
    .oh-tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; padding: 20px 24px; }
    .oh-tile { display: flex; align-items: center; gap: 14px; padding: 18px; border-radius: 14px; background: #f8faff;
      border: 1px solid #e6ecf7; cursor: pointer; transition: transform .15s, box-shadow .15s; }
    .oh-tile:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,0,0,.06); }
    .oh-tile > .fa { width: 46px; height: 46px; border-radius: 12px; display: flex; align-items: center; justify-content: center;
      font-size: 20px; flex: 0 0 46px; }
    .oh-tile label { display: block; margin: 0; font-size: 14px; font-weight: 600; color: #333; }
    .oh-count { font-size: 26px; font-weight: 800; color: #111; line-height: 1.2; }
    .oh-types { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .oh-type { font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 10px; background: #eef3fc; color: #1e3a6e; cursor: pointer; }
    .oh-type:hover { background: #dbe6fa; }
    .oh-pending > .fa { background: #ffe9cc; color: #e8590c; }
    .oh-ok > .fa { background: #dcfce7; color: #15803d; }
    .oh-query > .fa { background: #ffe8e0; color: #bd0a0a; }
    .oh-tiles.four { grid-template-columns: repeat(4, 1fr); }
    .oh-apv > .fa { background: #e0e7ff; color: #4338ca; }
    .oh-off { display: inline-block; margin-top: 4px; font-size: 11px; font-weight: 600; background: #fef3c7; color: #92400e; border-radius: 10px; padding: 2px 8px; }
    .oh-sub { display: inline-block; margin-top: 4px; font-size: 11px; color: #64748b; }
    @media (max-width: 1100px) { .oh-tiles.four { grid-template-columns: repeat(2, 1fr); } }
    @media (max-width: 768px) { .oh-tiles { grid-template-columns: 1fr; } }
  `]
})
export class OfficerHomeComponent implements OnInit {
  @Input() userName: string | null = '';
  @Input() levels: WorkflowLevelInfo[] = [];
  /** All active levels of the workflow (not only mine). */
  @Input() allLevelsCount = 0;

  blocks: LevelBlock[] = [];
  fy = '';

  /** Auth Person Verification levels of this user, with pending counts. */
  apv: { levelId: number; levelName: string; count: number | null }[] = [];
  apvEnabled = false;
  private apvWf = injectApv(AuthPersonWorkflowService);

  constructor(private wf: ApprovalWorkflowService, private router: Router, private cdr: ChangeDetectorRef) { }

  /** Auth person tiles for a level block: same level name, else everything goes into the first block. */
  apvFor(b: LevelBlock): { levelId: number; levelName: string; count: number | null }[] {
    if (!this.apv.length || !this.blocks.length) return [];
    const norm = (x: string) => (x || '').trim().toLowerCase();
    const names = new Set(this.blocks.map(x => norm(x.level.LevelName)));
    const same = this.apv.filter(a => norm(a.levelName) === norm(b.level.LevelName));
    const orphans = b === this.blocks[0] ? this.apv.filter(a => !names.has(norm(a.levelName))) : [];
    return [...same, ...orphans];
  }

  openVerify(): void { this.router.navigate(['/verify-auth-persons']); }

  private loadAuthPersonCounts(): void {
    this.apvWf.my().subscribe({
      next: (m) => {
        this.apvEnabled = !!m?.Enabled;
        const mine = (m?.Levels || []).filter(l => (m?.MyLevelIds || []).includes(l.LevelId));
        this.apv = mine.map(l => ({ levelId: l.LevelId, levelName: l.LevelName, count: this.apvEnabled ? null : 0 }));
        this.cdr.detectChanges();
        if (!this.apvEnabled) return;
        this.apv.forEach(a => this.apvWf.queue(a.levelId, 'Pending').subscribe({
          next: (r) => { a.count = (r?.Items || []).length; this.cdr.detectChanges(); },
          error: () => { a.count = 0; this.cdr.detectChanges(); }
        }));
      },
      error: () => { this.apv = []; }
    });
  }

  ngOnInit(): void {
    const d = new Date();
    const y = d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear();
    this.fy = `${y}-${y + 1}`;

    this.blocks = [...(this.levels || [])]
      .sort((a, b) => a.Position - b.Position)
      .map(level => ({ level, tiles: this.tilesFor(level) }));

    this.blocks.forEach(b => this.loadCounts(b));
    this.loadAuthPersonCounts();
  }

  /** Remember level + tab + liquor type, then open Check Demand Raise on it (that page restores this view). */
  open(level: WorkflowLevelInfo, tab: WorkflowTab, userType?: string | null): void {
    try {
      sessionStorage.setItem('wf_last_view', JSON.stringify({ levelId: level.LevelId, tab, userType: userType || null }));
    } catch { }
    this.router.navigate(['/officeapplication']);
  }

  /** Whole tile opens every liquor type; a chip opens just that type. */
  firstType(_t: Tile): string { return 'ALL'; }

  /** Check Demand Raise shows one financial year (the current one) and one liquor type at a time – count the same way. */
  private inYear(items: any[]): any[] {
    return items.filter(i => !i?.FinancialYear || String(i.FinancialYear).trim() === this.fy);
  }

  private split(items: any[]): TypeCount[] {
    const names: Record<string, string> = { FL: 'Foreign Liquor', CL: 'Country Liquor', HB: 'Hotel / Bar' };
    const counts = new Map<string, number>();
    for (const i of items) {
      const t = String(i?.UserType || '').trim().toUpperCase();
      if (t) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return ['FL', 'CL', 'HB', ...[...counts.keys()].filter(k => !['FL', 'CL', 'HB'].includes(k))]
      .filter(k => counts.has(k))
      .map(k => ({ type: k, label: names[k] || k, count: counts.get(k)! }));
  }

  private tabs(l: WorkflowLevelInfo): WorkflowTab[] {
    if (Array.isArray(l.Tabs) && l.Tabs.length) return l.Tabs;
    return l.IsFinal ? ['Others', 'Pending', 'FinalApproved', 'PermitDsc', 'Issued', 'Completed', 'Rejected', 'Queried'] : ['Others', 'Pending', 'Queried'];
  }

  /** The level just before the last one (Additional Commissioner) approves; lower levels only forward. */
  private approves(l: WorkflowLevelInfo): boolean {
    const n = (this.allLevelsCount || 0);
    return n > 1 && Number(l.Position) === n - 1;
  }

  private isFirst(l: WorkflowLevelInfo): boolean { return l.Responsibility === 'FIRST' || !!l.IsFirst; }

  private tilesFor(l: WorkflowLevelInfo): Tile[] {
    const t = this.tabs(l);
    // second tile: final levels → Sign & Generate Permit; Distilleries Office → Permit Issued (to receive); others → Pending at Other Levels
    const approvedTab: WorkflowTab = t.includes('FinalApproved') ? 'FinalApproved' : t.includes('Issued') ? 'Issued' : 'Others';
    // First level: "Query" = applications that came back to me with a query (they sit in Pending).
    // Other levels: "Query" = applications I sent back (Queried tab).
    const queryTab: WorkflowTab = this.isFirst(l) || !t.includes('Queried') ? 'Pending' : 'Queried';
    return [
      { key: 'pending', label: 'Pending with Me', icon: 'fa-hourglass-half', css: 'oh-pending', count: null, openTab: 'Pending', byType: [] },
      { key: 'approved', label: approvedTab === 'FinalApproved' ? 'Approved – Sign & Permit pending' : approvedTab === 'Issued' ? 'Permit Issued' : 'Pending at Other Levels', icon: 'fa-check-circle', css: 'oh-ok', count: null, openTab: approvedTab, byType: [] },
      { key: 'query', label: 'Query', icon: 'fa-question-circle', css: 'oh-query', count: null, openTab: queryTab, byType: [] }
    ];
  }

  private loadCounts(b: LevelBlock): void {
    const l = b.level;
    const t = this.tabs(l);
    const get = (tab: WorkflowTab) => t.includes(tab)
      ? this.wf.getQueue(l.LevelId, tab).pipe(
          map(r => ((r as any)?.Items ?? (Array.isArray(r) ? r : [])) as any[]),
          catchError(() => of([] as any[])))
      : of([] as any[]);

    forkJoin({
      pending: get('Pending'),
      approved: get('Others'),
      permit: get('FinalApproved'),
      issued: get('Issued'),
      queried: get('Queried')
    }).subscribe(r => {
      const set = (key: Tile['key'], list: any[]) => {
        const x = b.tiles.find(i => i.key === key);
        if (!x) return;
        const mine = this.inYear(list);
        x.count = mine.length;
        x.byType = this.split(mine);
      };
      set('pending', r.pending);
      set('approved', t.includes('FinalApproved') ? r.permit : t.includes('Issued') ? r.issued : r.approved);
      set('query', this.isFirst(l) ? r.pending.filter(i => i?.HasQuery) : r.queried);
      this.cdr.detectChanges();
    });
  }
}
