import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Branding, Tenant } from '../../shared/models/tenant';
import { brandPalette } from '../utils/brand-colors';

const BRAND_PROPS = [
  '--brand',
  '--brand-hover',
  '--brand-deep',
  '--brand-soft',
  '--brand-soft-strong',
  '--brand-fg',
  '--brand-text',
  '--brand-accent',
];

@Injectable({
  providedIn: 'root',
})
export class TenantThemeService {
  private title = inject(Title);

  /**
   * Aplica logo/cores/título/favicon do tenant ativo em runtime. Chamado pelo
   * tenantResolver (páginas públicas) e depois de login/switch-tenant (admin).
   */
  apply(branding: Branding | Tenant): void {
    const root = document.documentElement.style;
    const colors = this.colorsOf(branding);
    const palette = brandPalette(colors.primary, colors.secondary);

    // Só a cor principal e a secundária entram na interface; as demais
    // variações são derivadas para garantir contraste com qualquer marca.
    root.setProperty('--brand', palette.brand);
    root.setProperty('--brand-hover', palette.hover);
    root.setProperty('--brand-deep', palette.deep);
    root.setProperty('--brand-soft', palette.soft);
    root.setProperty('--brand-soft-strong', palette.softStrong);
    root.setProperty('--brand-fg', palette.fg);
    root.setProperty('--brand-text', palette.text);
    root.setProperty('--brand-accent', palette.accent);

    this.title.setTitle(`Eventos ${branding.name}`);
    this.setFavicon(branding.favicon_url ?? branding.logo_url ?? undefined);
  }

  /** Restaura o título/tema padrão da plataforma (raiz, login, "cliente não encontrado"). */
  reset(): void {
    const root = document.documentElement.style;

    for (const prop of BRAND_PROPS) {
      root.removeProperty(prop);
    }

    this.title.setTitle('Muvens Eventos');
    this.setFavicon(undefined);
  }

  private colorsOf(branding: Branding | Tenant) {
    if ('colors' in branding) {
      return branding.colors;
    }

    return {
      primary: branding.primary_color,
      secondary: branding.secondary_color,
      accent: branding.accent_color,
      surface: branding.surface_color,
    };
  }

  private setFavicon(url?: string): void {
    const href = url ?? 'logo.png';
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');

    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }

    link.href = href;
  }
}
