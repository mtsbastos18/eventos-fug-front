import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

import { authInterceptor } from './auth-interceptor';
import { CustomerAuthService } from '../services/customer-auth';
import { environment } from '../../../environments/environment';

/** JWT de participante bem formado: só o backend sabe que ele foi revogado. */
function customerJwt(expInSeconds = 3600): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '');
  return `${b64({ alg: 'HS256' })}.${b64({ typ: 'customer', exp: Math.floor(Date.now() / 1000) + expInSeconds })}.sig`;
}

/**
 * Regressão de 2026-10-06: o front chamava `/customer/auth/logout` em loop e
 * derrubava o participante.
 *
 * Causa: num 401 o interceptor chamava `customerAuth.logout()`, que faz um
 * POST para a rota de logout — protegida por `auth:customer`, então também
 * voltava 401 e caía no mesmo `catchError`, para sempre. Se o usuário entrasse
 * de novo no meio disso, o POST seguinte levava o token novo e o revogava.
 */
describe('authInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let customerAuth: CustomerAuthService;
  let router: Router;
  let toastr: { info: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; success: ReturnType<typeof vi.fn> };
  let token: string;

  beforeEach(() => {
    localStorage.clear();
    token = customerJwt();
    localStorage.setItem(CustomerAuthService.TOKEN_KEY, token);
    toastr = { info: vi.fn(), error: vi.fn(), success: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: ToastrService, useValue: toastr },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    customerAuth = TestBed.inject(CustomerAuthService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('encerra a sessão do participante num 401 sem chamar a API de logout', () => {
    client.get(`${environment.apiUrl}/customer/auth/me`).subscribe({ error: () => {} });

    const req = http.expectOne((r) => r.url.endsWith('/customer/auth/me'));
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    req.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(customerAuth.isAuthenticated()).toBe(false);
    // Nenhum POST de logout pendente: é ele que realimentava o loop.
    http.verify();
  });

  it('num 401 do pedido, leva para a tela de entrar do cliente e volta ao checkout depois', () => {
    vi.spyOn(router, 'url', 'get').mockReturnValue('/e/fug/checkout');
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    client.post(`${environment.apiUrl}/t/fug/orders`, {}).subscribe({ error: () => {} });
    http.expectOne((r) => r.url.endsWith('/t/fug/orders'))
      .flush({ message: 'Unauthenticated.' }, { status: 401, statusText: 'Unauthorized' });

    expect(navigate).toHaveBeenCalledWith(['/e', 'fug', 'entrar']);
    expect(customerAuth.consumeIntent()).toBe('/e/fug/checkout');
    expect(toastr.info).toHaveBeenCalled();
  });

  it('não manda o token do admin numa rota de participante', () => {
    localStorage.setItem('token', 'token-do-admin');
    client.post(`${environment.apiUrl}/t/fug/orders`, {}).subscribe({ error: () => {} });

    const req = http.expectOne((r) => r.url.endsWith('/t/fug/orders'));
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    req.flush({});
  });
});
