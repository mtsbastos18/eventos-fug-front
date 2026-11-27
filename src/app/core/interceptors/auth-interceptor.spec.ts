import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { authInterceptor } from './auth-interceptor';
import { CustomerAuthService } from '../services/customer-auth';
import { environment } from '../../../environments/environment';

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

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(CustomerAuthService.TOKEN_KEY, 'token-expirado');

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    customerAuth = TestBed.inject(CustomerAuthService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('encerra a sessão do participante num 401 sem chamar a API de logout', () => {
    client.get(`${environment.apiUrl}/customer/auth/me`).subscribe({ error: () => {} });

    const req = http.expectOne((r) => r.url.endsWith('/customer/auth/me'));
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-expirado');
    req.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(customerAuth.isAuthenticated()).toBe(false);
    // Nenhum POST de logout pendente: é ele que realimentava o loop.
    http.verify();
  });
});
