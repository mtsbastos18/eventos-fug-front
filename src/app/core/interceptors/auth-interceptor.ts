import { HttpInterceptorFn, HttpErrorResponse, HttpHandlerFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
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
  const toastr = inject(ToastrService);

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
          sendCustomerToLogin(router, customerAuth, toastr);
        } else if (req.url.endsWith('/auth/refresh')) {
          // A própria renovação foi recusada: quem pediu decide (abaixo).
        } else if (!req.url.endsWith('/auth/login') && authService.getToken()) {
          return renewAndRetry(authReq, token, next, authService, router);
        } else {
          authService.logout();
          router.navigate(['/login']);
        }
      }
      return throwError(() => error);
    }),
  );
};

/**
 * Token do admin vencido: renova e repete a requisição, em vez de deslogar.
 *
 * O token dura 60 min. Antes, a primeira requisição depois disso voltava 401 e o
 * usuário caía no login — no totem do evento, no meio do check-in, toda hora.
 * Só desloga quando a renovação é RECUSADA (passou da janela de 14 dias, usuário
 * removido) ou quando a requisição repetida com o token novo ainda dá 401.
 */
function renewAndRetry(
  req: HttpRequest<unknown>,
  usedToken: string | null,
  next: HttpHandlerFn,
  authService: AuthService,
  router: Router,
) {
  const current = authService.getToken();
  // Outra requisição já renovou enquanto esta viajava com o token antigo
  // (que agora está na blacklist): basta repetir com o atual.
  const token$ = current && current !== usedToken ? of(current) : authService.refreshToken();

  const logoutAndRethrow = (err: unknown) => {
    authService.logout();
    router.navigate(['/login']);
    return throwError(() => err);
  };

  return token$.pipe(
    catchError((refreshError: HttpErrorResponse) =>
      // Sem rede/servidor fora do ar não é sessão vencida: mantém o login.
      refreshError?.status === 401 || refreshError?.status === 403 || !(refreshError instanceof HttpErrorResponse)
        ? logoutAndRethrow(refreshError)
        : throwError(() => refreshError),
    ),
    switchMap((newToken) =>
      next(req.clone({ setHeaders: { Authorization: `Bearer ${newToken}` } })).pipe(
        catchError((retryError: HttpErrorResponse) =>
          retryError.status === 401 ? logoutAndRethrow(retryError) : throwError(() => retryError),
        ),
      ),
    ),
  );
}

/**
 * Sessão do participante recusada no meio do site de um cliente: leva para a
 * tela de entrar desse cliente e volta para onde a pessoa estava.
 *
 * Sem isto ela ficava parada no checkout vendo o "Unauthenticated." cru do
 * Laravel. O carrinho sobrevive (fica no localStorage), então basta voltar.
 */
function sendCustomerToLogin(
  router: Router,
  customerAuth: CustomerAuthService,
  toastr: ToastrService,
): void {
  const url = router.url;
  const match = url.match(/^\/e\/([^/?#]+)/);

  // Fora do site de um cliente, ou já na tela de entrar: não há para onde mandar.
  if (!match || /^\/e\/[^/?#]+\/(entrar|criar-conta)/.test(url)) {
    return;
  }

  customerAuth.rememberIntent(url);
  toastr.info('Sua sessão expirou. Entre novamente para continuar.');
  router.navigate(['/e', match[1], 'entrar']);
}
