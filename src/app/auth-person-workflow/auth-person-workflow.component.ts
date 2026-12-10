import { ChangeDetectorRef, Component, Input, OnInit } from '@angular/core';
import { CommonModule, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SidebarComponent } from '../sidebar/sidebar.component';
import { ToastService } from '../services/toast.service';
import { AuthPersonWorkflowService } from '../services/auth-person-workflow.service';

/** Admin: Authorised Person verification workflow – ON/OFF, levels in order, users per level. */
@Component({
  selector: 'app-auth-person-workflow',
  standalone: true,
  imports: [CommonModule, NgTemplateOutlet, FormsModule, SidebarComponent],
  templateUrl: './auth-person-workflow.component.html',
  styleUrl: './auth-person-workflow.component.css'
})
export class AuthPersonWorkflowComponent implements OnInit {
  /** true = shown as a tab inside Approval Workflow (no own sidebar / page frame). */
  @Input() embedded = false;
  cfg: any = null;
  loading = false;
  saving = false;
  newLevelName = '';
  addUserSel: { [levelId: number]: number | null } = {};
  editId: number | null = null;
  editName = '';
  showPaused = false;

  constructor(private wf: AuthPersonWorkflowService, private toast: ToastService, private cdr: ChangeDetectorRef) { }

  ngOnInit(): void { this.load(); }

  get activeLevels(): any[] { return (this.cfg?.Levels || []).filter((l: any) => l.IsActive).sort((a: any, b: any) => a.Position - b.Position); }
  get pausedLevels(): any[] { return (this.cfg?.Levels || []).filter((l: any) => !l.IsActive); }

  usersNotIn(level: any): any[] {
    const ids = new Set((level.Users || []).map((u: any) => u.UserId));
    return (this.cfg?.AllUsers || []).filter((u: any) => !ids.has(u.UserId));
  }

  /** "CHANDAN DEWANGAN – ADO (Officer)": login name shown too, because two users can have the same full name. */
  userLabel(u: any): string {
    const full = (u.FullName || '').trim();
    const login = (u.Username || '').trim();
    const name = full && login && full.toLowerCase() !== login.toLowerCase() ? `${full} – ${login}` : (full || login);
    return `${name}${u.RoleName ? ' (' + u.RoleName + ')' : ''}`;
  }

  load(): void {
    this.loading = true;
    this.wf.config().subscribe({
      next: (c) => { this.cfg = c; this.loading = false; this.cdr.detectChanges(); },
      error: (err) => { this.loading = false; this.toast.show(err?.error?.message || 'Could not load.', { class: 'danger' }); this.cdr.detectChanges(); }
    });
  }

  private run(obs: any, ok?: string): void {
    this.saving = true;
    obs.subscribe({
      next: (res: any) => { this.saving = false; this.toast.show(res?.message || ok || 'Saved.', { class: 'success' }); this.load(); },
      error: (err: any) => { this.saving = false; this.toast.show(err?.error?.message || 'Could not save.', { class: 'danger' }); this.load(); }
    });
  }

  toggleEnabled(on: boolean): void { this.run(this.wf.enable(on)); }

  addLevel(): void {
    const n = this.newLevelName.trim();
    if (!n) return;
    this.newLevelName = '';
    this.run(this.wf.addLevel(n));
  }

  startEdit(l: any): void { this.editId = l.LevelId; this.editName = l.LevelName; }
  saveEdit(l: any): void {
    const n = this.editName.trim();
    this.editId = null;
    if (n && n !== l.LevelName) this.run(this.wf.renameLevel(l.LevelId, n));
  }

  move(l: any, dir: -1 | 1): void {
    const list = this.activeLevels.map(x => x.LevelId);
    const i = list.indexOf(l.LevelId), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.run(this.wf.reorder(list), 'Order saved.');
  }

  toggleLevel(l: any): void {
    if (l.IsActive && !confirm(`Pause level "${l.LevelName}"?`)) return;
    this.run(this.wf.toggleLevel(l.LevelId));
  }

  deleteLevel(l: any): void {
    if (!confirm(`Delete level "${l.LevelName}"?`)) return;
    this.run(this.wf.deleteLevel(l.LevelId));
  }

  addUser(l: any): void {
    const uid = Number(this.addUserSel[l.LevelId] || 0);
    if (!uid) { this.toast.show('Select a user first.', { class: 'danger' }); return; }
    this.addUserSel[l.LevelId] = null;
    this.run(this.wf.addUser(l.LevelId, uid));
  }

  removeUser(u: any): void { this.run(this.wf.removeUser(u.MapId)); }
}
