import { Routes } from '@angular/router';
<<<<<<< HEAD
import { LoginComponent } from './features/auth/login/login.component';
import { StockentryComponent } from './features/stock/stockentry/stockentry.component';
import { HomeComponent } from './features/home/home/home.component';
import { ApplicationformflComponent } from './features/application/applicationform-fl/applicationform-fl.component';
import { OfficeapplicationComponent } from './features/office/officeapplication/officeapplication.component';
import { InventorydetailsComponent } from './features/stock/inventorydetails/inventorydetails.component';
import { RoleGuard } from './core/guards/role.guard';
import { AuthGuard } from './core/guards/auth.guard';
import { UserTypeGuard } from './core/guards/user-type.guard';
import { ApplicationHistoryComponent } from './features/application/application-history/application-history.component';
import { OfficeApplicationDetailComponent } from './features/office/office-application-detail/office-application-detail.component';
import { ApplicationDetailComponent } from './features/application/application-detail/application-detail.component';
import { StockReportComponent } from './features/stock/stock-report/stock-report.component';
import { StockLedgerComponent } from './features/stock/stock-ledger/stock-ledger.component';
import { ApplicationfromClComponent } from './features/application/applicationfrom-cl/applicationfrom-cl.component';
// import { ApplicationfromCLFLComponent } from './applicationfrom-clfl/applicationfrom-clfl.component';  // folder not in project
import { WastageLableComponent } from './features/wastage/wastage-lable/wastage-lable.component';
import { DestroyLabelComponent } from './features/wastage/destroy-label/destroy-label.component';
import { ApplicationformDistrictBarComponent } from './features/application/applicationform-district-bar/applicationform-district-bar.component';
import { CreateIndentComponent } from './features/indent/create-indent/create-indent.component';
import { IndentRequestComponent } from './features/indent/indent-request/indent-request.component';
import { BarapplicationComponent } from './features/application/barapplication/barapplication.component';
import { BarapplicationHistoryComponent } from './features/application/barapplication-history/barapplication-history.component';
import { HBApplicationDetailComponent } from './features/application/hb-application-detail/hb-application-detail.component';
import { ApplicationformDistrictComponent } from './features/application/applicationform-district/applicationform-district.component';
import { CreateAuthPersonComponent } from './features/auth-person/create-auth-person/create-auth-person.component';
import { RootMasterComponent } from './features/root/root-master/root-master.component';
import { RootApprovalComponent } from './features/root/root-approval/root-approval.component';
import { VerifyAuthPersonsComponent } from './features/auth-person/verify-auth-persons/verify-auth-persons.component';
import { HandoverOtpModalComponent } from './features/office/handover-otp-modal/handover-otp-modal.component';
=======
import { LoginComponent } from './login/login.component';
import { StockentryComponent } from './stockentry/stockentry.component';
import { HomeComponent } from './home/home.component';
import { ApplicationformflComponent } from './applicationform-fl/applicationform-fl.component';
import { OfficeapplicationComponent } from './officeapplication/officeapplication.component';
import { InventorydetailsComponent } from './inventorydetails/inventorydetails.component';
import { RoleGuard } from './guards/role.guard';
import { AuthGuard } from './guards/auth.guard';
import { UserTypeGuard } from './guards/user-type.guard';
import { ApplicationHistoryComponent } from './application-history/application-history.component';
import { OfficeApplicationDetailComponent } from './office-application-detail/office-application-detail.component';
import { ApplicationDetailComponent } from './application-detail/application-detail.component';
import { StockReportComponent } from './stock-report/stock-report.component';
import { StockLedgerComponent } from './stock-ledger/stock-ledger.component';
import { ApplicationfromClComponent } from './applicationfrom-cl/applicationfrom-cl.component';
// import { ApplicationfromCLFLComponent } from './applicationfrom-clfl/applicationfrom-clfl.component';  // folder not in project
import { WastageLableComponent } from './wastage-lable/wastage-lable.component';
import { DestroyLabelComponent } from './destroy-label/destroy-label.component';
import { ApplicationformDistrictBarComponent } from './applicationform-district-bar/applicationform-district-bar.component';
import { CreateIndentComponent } from './create-indent/create-indent.component';
import { IndentRequestComponent } from './indent-request/indent-request.component';
import { BarapplicationComponent } from './barapplication/barapplication.component';
import { BarapplicationHistoryComponent } from './barapplication-history/barapplication-history.component';
import { HBApplicationDetailComponent } from './hb-application-detail/hb-application-detail.component';
import { ApplicationformDistrictComponent } from './applicationform-district/applicationform-district.component';
import { CreateAuthPersonComponent } from './create-auth-person/create-auth-person.component';
import { RootMasterComponent } from './root-master/root-master.component';
import { RootApprovalComponent } from './root-approval/root-approval.component';
import { VerifyAuthPersonsComponent } from './verify-auth-persons/verify-auth-persons.component';
import { HandoverOtpModalComponent } from './handover-otp-modal/handover-otp-modal.component';
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a

export const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: LoginComponent, canActivate: [AuthGuard] },

  // ================= Admin, Staff & Office Combined Routes =================
  {
    path: 'stockentry',
    component: StockentryComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'District', 'Staff'] }
  },
  {
    path: 'inventorydetails',
    component: InventorydetailsComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'District', 'Nashik Admin', 'Staff'] }
  },
  {
    path: 'officeapplication',
    component: OfficeapplicationComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'District', 'Officer', 'Staff', 'welcome_distilleries'] }
  },
  {
    path: 'office-application/:id',
    component: OfficeApplicationDetailComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'District', 'Bar', 'Officer', 'Staff', 'welcome_distilleries', 'User'] }
  },
  {
    path: 'stock-report',
    component: StockReportComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'Staff'] }
  },
  {
    path: 'stock-Ledger',
    component: StockLedgerComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'Staff'] }
  },
  {
    path: 'create-Indent',
    component: CreateIndentComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'Staff'] }
  },
  {
    path: 'verify-auth-persons',
    component: VerifyAuthPersonsComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'Staff'] }
  },
  {
    path: 'handover-otp-modal',
    component: HandoverOtpModalComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'Officer', 'Staff'] }
  },

  // ================= Nashik Admin Routes =================
  {
    path: 'nashik-stockentry',
    component: StockentryComponent,
    canActivate: [RoleGuard],
    data: { role: 'Nashik Admin' }
  },
  {
    path: 'nashik-inventorydetails',
    component: InventorydetailsComponent,
    canActivate: [RoleGuard],
    data: { role: 'Nashik Admin' }
  },
  {
    path: 'indent-Request',
    component: IndentRequestComponent,
    canActivate: [RoleGuard],
    data: { role: 'Nashik Admin' }
  },

  // ================= User / District / Bar Routes =================
  {
    path: 'applicationform',
    component: ApplicationformflComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'District', 'Bar', 'welcome_distilleries'] }
  },
  {
    path: 'applicationHistory',
    component: ApplicationHistoryComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'District', 'Bar', 'Admin', 'welcome_distilleries'] }
  },
  {
    path: 'application-detail/:id',
    component: ApplicationDetailComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'Bar', 'District', 'Admin', 'welcome_distilleries'] }
  },
  {
    path: 'HBapplication-detail/:id',
    component: HBApplicationDetailComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'Bar', 'District'] }
  },
  {
    path: 'wastagelable',
    component: WastageLableComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'Bar', 'welcome_distilleries'] }
  },
  {
    // old "Auth Person Workflow" menu → now the 3rd tab of Approval Workflow
    path: 'auth-person-workflow',
    redirectTo: 'approval-workflow-management?tab=AP',
    pathMatch: 'full'
  },
  {
    path: 'hologram-account',
<<<<<<< HEAD
    loadComponent: () => import('./features/hologram/hologram-account/hologram-account.component').then(m => m.HologramAccountComponent),
=======
    loadComponent: () => import('./hologram-account/hologram-account.component').then(m => m.HologramAccountComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard],
    data: { role: ['User', 'Supplier', 'District', 'Bar', 'welcome_distilleries'] }
  },
  {
    path: 'hologram-account-verify',
<<<<<<< HEAD
    loadComponent: () => import('./features/hologram/hologram-account-verify/hologram-account-verify.component').then(m => m.HologramAccountVerifyComponent),
=======
    loadComponent: () => import('./hologram-account-verify/hologram-account-verify.component').then(m => m.HologramAccountVerifyComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'Officer', 'District', 'Staff'] }
  },
  {
    path: 'label-master',
<<<<<<< HEAD
    loadComponent: () => import('./features/hologram/label-master/label-master.component').then(m => m.LabelMasterComponent),
=======
    loadComponent: () => import('./label-master/label-master.component').then(m => m.LabelMasterComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard],
    data: { role: ['Admin'] }
  },
  {
    path: 'hologram-master',
<<<<<<< HEAD
    loadComponent: () => import('./features/hologram/hologram-master/hologram-master.component').then(m => m.HologramMasterComponent),
=======
    loadComponent: () => import('./hologram-master/hologram-master.component').then(m => m.HologramMasterComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard],
    data: { role: ['Admin'] }
  },
  {
    path: 'wastage-review',
<<<<<<< HEAD
    loadComponent: () => import('./features/wastage/wastage-review/wastage-review.component').then(m => m.WastageReviewComponent),
=======
    loadComponent: () => import('./wastage-review/wastage-review.component').then(m => m.WastageReviewComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'District'] }
  },
  {
    path: 'destroylabel',
    component: DestroyLabelComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin'] }
  },
  {
    path: 'ApplicationformDistrictBar',
    component: ApplicationformDistrictBarComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'Bar'] }
  },
  {
    path: 'barapplication',
    component: BarapplicationComponent,
    canActivate: [RoleGuard],
    data: { role: ['District'] }
  },
  {
    path: 'barapplication-history',
    component: BarapplicationHistoryComponent,
    canActivate: [RoleGuard],
    data: { role: ['District', 'Bar'] }
  },
  // Root Master (Database/039): menus come from the sidebar (/RouteMaster/me), the API checks who may act
  { path: 'root-master', component: RootMasterComponent, canActivate: [RoleGuard] },
  { path: 'root-approval', component: RootApprovalComponent, canActivate: [RoleGuard] },
  // CL Hologram Pradaay Form (Database/043): Distilleries Officer verifies after Permit Received – the API checks the plant
  {
    path: 'create-auth-person',
    component: CreateAuthPersonComponent,
    canActivate: [RoleGuard],
    data: { role: ['User', 'District', 'Bar', 'welcome_distilleries'] }
  },
  {
    path: 'ApplicationformDistrict',
    component: ApplicationformDistrictComponent,
    canActivate: [RoleGuard],
    data: { role: ['District'] }
  },

  // ================= Direct Forms =================
  { path: 'cl', component: ApplicationfromClComponent },
  { path: 'fl', component: ApplicationformflComponent },
  // { path: 'flcl', component: ApplicationfromCLFLComponent },  // folder not in project

  // ================= Approval Workflow Management (menu via Page_Master / Role_Page; API checks Admin) =================
  {
    path: 'approval-workflow-management',
<<<<<<< HEAD
    loadComponent: () => import('./features/approval/approval-workflow-management/approval-workflow-management.component').then(m => m.ApprovalWorkflowManagementComponent),
=======
    loadComponent: () => import('./approval-workflow-management/approval-workflow-management.component').then(m => m.ApprovalWorkflowManagementComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard],
    data: { role: ['Admin'] }
  },

  {
    path: 'role-access-control',
<<<<<<< HEAD
    loadComponent: () => import('./features/admin/role-access-control/role-access-control.component').then(m => m.RoleAccessControlComponent),
=======
    loadComponent: () => import('./role-access-control/role-access-control.component').then(m => m.RoleAccessControlComponent),
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a
    canActivate: [RoleGuard]
  },

  // ================= Home Route =================
  {
    path: 'home',
    component: HomeComponent,
    canActivate: [RoleGuard],
    data: { role: ['Admin', 'User', 'District', 'Bar', 'welcome_distilleries', 'Officer', 'Staff','Deo'] }
  },

  // ================= Default Fallback Route =================
  { path: '**', redirectTo: 'home' }
];