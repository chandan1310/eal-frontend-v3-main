import { FileViewerComponent } from './shared/components/file-viewer.component';
import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SidebarComponent } from './layout/sidebar/sidebar.component';
import { StockentryComponent } from './features/stock/stockentry/stockentry.component';
import { LoginComponent } from "./features/auth/login/login.component";
import { ToastComponent } from './layout/toast/toast.component';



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
