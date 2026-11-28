import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { CustomerAuthService } from '../services/customer-auth';

/**
 * Protege as áreas que exigem conta de participante.
 *
 * Preserva a intenção: quem foi interrompido no meio de uma compra volta
 * exatamente para onde estava depois de entrar.
 */
export const customerGuard: CanActivateFn = (route, state) => {
  const customerAuth = inject(CustomerAuthService);
  const router = inject(Router);

  if (customerAuth.ensureValidSession()) {
    return true;
  }

  customerAuth.rememberIntent(state.url);

  // O login do participante vive sob o path do cliente: a conta é global, mas
  // a navegação é dentro da loja de um cliente (SDD §8.1).
  const tenantSlug = route.parent?.params?.['tenantSlug'] ?? route.params?.['tenantSlug'];

  return router.createUrlTree(
    tenantSlug ? ['/e', tenantSlug, 'entrar'] : ['/'],
  );
};
