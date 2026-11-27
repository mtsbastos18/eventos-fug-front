import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TenantService } from '../../../core/services/tenant';
import { initialsOf } from '../../../core/utils/initials';

/**
 * Marca do cliente num quadrado na cor da marca: o logo, se houver e carregar,
 * ou as iniciais do nome. A placa colorida é proposital — muitos logos foram
 * feitos para fundo colorido (são brancos) e sumiriam direto no branco.
 */
@Component({
  selector: 'app-brand-mark',
  imports: [CommonModule],
  template: `
    <span [class]="'bg-primary text-primary-fg grid place-items-center shrink-0 font-bold ' + sizeClass"
      aria-hidden="true">
      <img *ngIf="logo && failedUrl !== logo; else initialsTpl" [src]="logo" alt=""
        class="max-h-full max-w-full object-contain" (error)="failedUrl = logo">
      <ng-template #initialsTpl>{{ initials }}</ng-template>
    </span>
  `,
})
export class BrandMarkComponent {
  private tenantService = inject(TenantService);

  /** Tamanho, raio, padding e fonte, ex.: 'h-8 w-8 rounded-lg p-1 text-xs'. */
  @Input() sizeClass = 'h-8 w-8 rounded-lg p-1 text-xs';

  failedUrl: string | null = null;

  get logo(): string | null {
    return this.tenantService.currentTenant()?.logo_url ?? null;
  }

  get initials(): string {
    return initialsOf(this.tenantService.currentTenant()?.name ?? 'Storia');
  }
}
