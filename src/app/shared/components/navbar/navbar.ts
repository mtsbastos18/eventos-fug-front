import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { TenantService } from '../../../core/services/tenant';
import { TenantThemeService } from '../../../core/services/tenant-theme';

@Component({
  selector: 'app-navbar',
  imports: [CommonModule, RouterLink],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css',
})
export class NavbarComponent {
  authService = inject(AuthService);
  customerAuth = inject(CustomerAuthService);
  tenantService = inject(TenantService);
  private theme = inject(TenantThemeService);
  router = inject(Router);

  get homeLink(): string {
    const tenant = this.tenantService.currentTenant();
    return tenant ? `/e/${tenant.slug}` : '/';
  }

  /**
   * Dentro do site de um cliente, quem navega é o PARTICIPANTE, não o
   * organizador. O botão do cabeçalho leva à conta dele, e não ao painel
   * administrativo — que continua acessível pela home da plataforma.
   */
  get isTenantContext(): boolean {
    return !!this.tenantService.currentTenant();
  }

  get tenantName(): string {
    return this.tenantService.currentTenant()?.name ?? 'Muvens Eventos';
  }

  get tenantLogo(): string | null {
    return this.tenantService.currentTenant()?.logo_url ?? null;
  }

  /** Logo que falhou ao carregar; outro cliente (outra URL) tenta de novo. */
  failedLogo: string | null = null;

  get accountLink(): string {
    const tenant = this.tenantService.currentTenant();
    return `/e/${tenant?.slug}/minha-conta/ingressos`;
  }

  /** Só o primeiro nome: o cabeçalho é estreito e o resto não acrescenta. */
  get customerFirstName(): string | null {
    const name = this.customerAuth.currentCustomer()?.name;
    return name ? name.split(' ')[0] : null;
  }

  logout() {
    this.authService.logout();
    this.tenantService.clear();
    this.theme.reset();
    this.router.navigate(['/login']);
  }
}
