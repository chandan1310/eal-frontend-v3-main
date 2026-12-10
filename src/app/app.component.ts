<<<<<<< HEAD
import { FileViewerComponent } from './shared/components/file-viewer.component';
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from './layout/sidebar/sidebar.component';
import { StockentryComponent } from './features/stock/stockentry/stockentry.component';
import { LoginComponent } from "./features/auth/login/login.component";
import { ToastComponent } from './layout/toast/toast.component';
=======
import { FileViewerComponent } from './shared/file-viewer.component';
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from './sidebar/sidebar.component';
import { StockentryComponent } from './stockentry/stockentry.component';
import { LoginComponent } from "./login/login.component";
import { ToastComponent } from './toast/toast.component';
>>>>>>> f80c290e575b8d036ac941ab4a1dfd8d3fdeaa6a



@Component({
    selector: 'app-root',
    standalone: true,
    imports: [RouterOutlet, ToastComponent, FileViewerComponent],
    templateUrl: './app.component.html',
    styleUrl: './app.component.css'
})
export class AppComponent {
  title = 'EAL';
}
