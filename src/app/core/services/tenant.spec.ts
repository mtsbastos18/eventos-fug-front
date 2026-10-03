import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { TenantService } from './tenant';
import { Branding } from '../../shared/models/tenant';

const adminTenant = {
  id: 7,
  name: 'Cliente do Painel',
  slug: 'painel',
  logo_url: null,
  favicon_url: null,
  site_url: null,
  colors: { primary: '#112233', secondary: '#445566', accent: '#778899', surface: '#eeeeee' },
} as unknown as Branding;

const publicBranding: Branding = {
  name: 'Outro Cliente',
  slug: 'outro',
  logo_url: null,
  favicon_url: null,
  site_url: null,
  colors: { primary: '#aa0000', secondary: '#bb0000', accent: '#cc0000', surface: '#fafafa' },
};

const primaryColor = () => document.documentElement.style.getPropertyValue('--primary-dark');

describe('TenantService — cliente do admin x cliente do site público', () => {
  let service: TenantService;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TenantService);
  });

  it('abrir o site de outro cliente não troca o cliente do painel', () => {
    service.setCurrentTenant(adminTenant);

    service.showPublicTenant(publicBranding);

    expect(service.currentTenant()?.slug).toBe('outro');
    expect(primaryColor()).toBe('#aa0000');
    expect(service.adminTenant()?.slug).toBe('painel');
    expect(JSON.parse(localStorage.getItem('tenant') ?? '{}').slug).toBe('painel');
  });

  it('voltar ao painel restaura as cores e o cliente do admin', () => {
    service.setCurrentTenant(adminTenant);
    service.showPublicTenant(publicBranding);

    service.restoreAdminTenant();

    expect(service.currentTenant()?.slug).toBe('painel');
    expect(primaryColor()).toBe('#112233');
  });

  it('reaplica o tema do admin depois de recarregar a página', () => {
    // O switch-tenant recarrega a página: o cliente vem do localStorage, mas
    // as variáveis CSS do tema não sobrevivem ao reload.
    localStorage.setItem('tenant', JSON.stringify(adminTenant));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const reloaded = TestBed.inject(TenantService);
    expect(primaryColor()).toBe('');

    reloaded.restoreAdminTenant();

    expect(primaryColor()).toBe('#112233');
  });
});
