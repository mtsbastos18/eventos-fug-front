import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Branding, Tenant, TenantMembership, TenantRole } from '../../shared/models/tenant';
import { AuthService } from './auth';
import { TenantThemeService } from './tenant-theme';

interface SwitchTenantResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  tenant: Tenant;
}

@Injectable({
  providedIn: 'root',
})
export class TenantService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl;
  private authService = inject(AuthService);
  private theme = inject(TenantThemeService);

  /**
   * Cliente ATIVO DO ADMIN — o do switch-tenant, persistido no localStorage.
   * É dele que sai o `X-Tenant-Id`. O site público nunca escreve aqui: antes
   * escrevia, e abrir `/e/outro-cliente` trocava o cliente do painel (cores,
   * logo e o header das requisições do admin).
   */
  readonly adminTenant = signal<Tenant | Branding | null>(this.readCachedTenant());

  /**
   * Cliente EM EXIBIÇÃO — o da página pública aberta (Branding) ou, no painel,
   * o próprio cliente do admin. Só memória: o admin o restaura ao entrar.
   */
  readonly currentTenant = signal<Branding | Tenant | null>(this.readCachedTenant());

  /** Clientes aos quais o usuário logado tem acesso (preenchido no login/my-tenants). */
  readonly availableTenants = signal<TenantMembership[]>(this.readCachedMemberships());

  /** Papel do usuário logado no tenant ativo (null se não houver vínculo conhecido). */
  readonly currentRole = computed<TenantRole | null>(() => {
    const tenant = this.currentTenant();
    const membership = tenant && 'id' in tenant ? this.availableTenants().find((t) => t.id === tenant.id) : undefined;
    return membership?.role ?? (this.authService.isMaster() ? 'master' : null);
  });

  /** Exportar, editar evento e pós-evento — tudo menos viewer. */
  readonly canManageEvents = computed(() => ['master', 'owner', 'staff'].includes(this.currentRole() ?? ''));

  /** Excluir e arquivar/restaurar evento — só master e owner. */
  readonly canDeleteEvents = computed(() => ['master', 'owner'].includes(this.currentRole() ?? ''));

  /** Dados públicos de apresentação de um tenant, pelo slug — sem autenticação. */
  getBranding(slug: string): Observable<Branding> {
    return this.http.get<Branding>(`${this.apiUrl}/t/${slug}/branding`);
  }

  /** Recarrega a lista de clientes do usuário logado (todos, se master). */
  loadMyTenants(): Observable<TenantMembership[]> {
    return this.http.get<TenantMembership[]>(`${this.apiUrl}/admin/my-tenants`).pipe(
      tap((tenants) => {
        this.availableTenants.set(tenants);
        localStorage.setItem('tenants', JSON.stringify(tenants));
      }),
    );
  }

  /**
   * Troca o tenant ativo: pede um token novo com o claim atualizado, aplica o
   * tema e recarrega a página — mais simples e robusto que propagar um evento
   * de refresh por cada componente que já tem dados carregados.
   */
  switchTenant(tenantId: number): Observable<SwitchTenantResponse> {
    return this.http.post<SwitchTenantResponse>(`${this.apiUrl}/admin/switch-tenant/${tenantId}`, {}).pipe(
      tap((res) => {
        this.authService.setToken(res.access_token);
        this.setCurrentTenant(res.tenant);
      }),
    );
  }

  /** Define o cliente ativo do admin (login/switch-tenant) e aplica o tema dele. */
  setCurrentTenant(tenant: Branding | Tenant): void {
    this.adminTenant.set(tenant);
    this.currentTenant.set(tenant);
    localStorage.setItem('tenant', JSON.stringify(tenant));
    this.theme.apply(tenant);
  }

  /** Exibe um cliente no site público sem tocar no cliente ativo do admin. */
  showPublicTenant(branding: Branding): void {
    this.currentTenant.set(branding);
    this.theme.apply(branding);
  }

  /**
   * Volta a exibir o cliente do admin. Chamado ao entrar no painel: cobre o
   * F5 (o tema não sobrevive ao reload — o switch-tenant recarrega a página
   * de propósito) e a volta de uma página pública de outro cliente.
   */
  restoreAdminTenant(): void {
    const tenant = this.adminTenant();
    this.currentTenant.set(tenant);

    if (tenant) {
      this.theme.apply(tenant);
    } else {
      this.theme.reset();
    }
  }

  reload(): void {
    window.location.reload();
  }

  clear(): void {
    this.adminTenant.set(null);
    this.currentTenant.set(null);
    this.availableTenants.set([]);
    localStorage.removeItem('tenant');
    localStorage.removeItem('tenants');
  }

  private readCachedTenant(): Branding | Tenant | null {
    const raw = localStorage.getItem('tenant');
    return raw ? JSON.parse(raw) : null;
  }

  private readCachedMemberships(): TenantMembership[] {
    const raw = localStorage.getItem('tenants');
    return raw ? JSON.parse(raw) : [];
  }
}
