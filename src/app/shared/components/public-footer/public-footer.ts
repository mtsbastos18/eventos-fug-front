import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TenantService } from '../../../core/services/tenant';
import { initialsOf } from '../../../core/utils/initials';

/** Rodapé das páginas públicas de um cliente: identifica o organizador e a plataforma. */
@Component({
  selector: 'app-public-footer',
  imports: [CommonModule],
  template: `
    <footer class="border-t border-zinc-200 bg-white mt-20">
      <div
        class="max-w-6xl mx-auto px-4 sm:px-6 py-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <span
            class="h-7 w-7 rounded-md bg-primary text-primary-fg grid place-items-center text-[11px] font-bold shrink-0"
            aria-hidden="true"
            >{{ initials }}</span
          >
          <span class="text-sm text-zinc-600 truncate">
            Eventos de <strong class="font-semibold text-zinc-900">{{ name }}</strong>
          </span>
        </div>
        <a
          *ngIf="siteUrl"
          [href]="siteUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="text-sm text-zinc-600 hover:text-zinc-900"
          >Site oficial</a
        >
        <span class="text-xs text-zinc-500"
          >Ingressos com <strong class="text-zinc-800">Muvens</strong></span
        >
      </div>
    </footer>
  `,
})
export class PublicFooterComponent {
  private tenantService = inject(TenantService);

  get name(): string {
    return this.tenantService.currentTenant()?.name ?? '';
  }

  get initials(): string {
    return initialsOf(this.name || 'Storia');
  }

  get siteUrl(): string | null {
    return this.tenantService.currentTenant()?.site_url ?? null;
  }
}
