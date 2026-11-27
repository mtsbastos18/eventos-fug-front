import { HttpInterceptorFn, HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../services/auth';
import { CustomerAuthService } from '../services/customer-auth';
import { TenantService } from '../services/tenant';

/**
 * Decide QUAL token vai na requisição (SDD-venda-ingressos §8.3).
 *
 * Existem duas sessões possíveis no mesmo navegador: o admin do cliente e a
 * conta do participante. Mandar o token errado não é só erro de autenticação —
 * o backend recusa com 401/403 por audiência (risco S6), e o efeito visível
 * seria o usuário ser deslogado do nada ao navegar.
 */
const CUSTOMER_PATHS = [
  '/customer/',
  '/orders',
  '/my/orders',
  '/my/tickets',
];

function isCustomerRequest(req: HttpRequest<unknown>): boolean {
  const url = req.url;

  // Rotas de admin nunca são do participante, mesmo contendo "/orders".
  if (url.includes('/admin/')) {
    return false;
  }

  return CUSTOMER_PATHS.some((path) => url.includes(path));
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const customerAuth = inject(CustomerAuthService);
  const tenantService = inject(TenantService);
  const router = inject(Router);

  const forCustomer = isCustomerRequest(req);
  const token = forCustomer ? customerAuth.getToken() : authService.getToken();

  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // O header de tenant só faz sentido no admin: nas rotas públicas o cliente
  // vem no próprio path (`/t/{slug}/...`).
  if (!forCustomer) {
    // `adminTenant`, e não `currentTenant`: este muda ao abrir o site público
    // de outro cliente, e o painel passaria a operar no cliente errado.
    const activeTenant = tenantService.adminTenant();
    const tenantId = activeTenant && 'id' in activeTenant ? activeTenant.id : undefined;
    if (tenantId) {
      headers['X-Tenant-Id'] = String(tenantId);
    }
  }

  const authReq = Object.keys(headers).length ? req.clone({ setHeaders: headers }) : req;

  return next(authReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) {
        if (forCustomer) {
          // Sessão do participante caiu: não mexe na sessão do admin nem
          // manda para o login do painel, que é outro mundo. `clearSession`, e
          // não `logout`: este faz um POST que voltaria 401 e cairia aqui de
          // novo, em loop.
          customerAuth.clearSession();
        } else {
          authService.logout();
          router.navigate(['/login']);
        }
      }
      return throwError(() => error);
    }),
  );
};
