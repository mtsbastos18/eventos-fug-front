import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { ToastrService } from 'ngx-toastr';

import { authInterceptor } from './auth-interceptor';
import { environment } from '../../../environments/environment';

/**
 * Regressão de 2026-12-01 (teste com os totens): a sessão do admin caía a cada
 * hora. O token vencia (JWT_TTL = 60 min), a próxima requisição voltava 401 e o
 * interceptor mandava para o login. Agora ele renova e repete a requisição.
 */
describe('authInterceptor — renovação do token do admin', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let navigate: ReturnType<typeof vi.fn>;

  const api = environment.apiUrl;
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('token', 'token-velho');

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: ToastrService, useValue: { info: vi.fn(), error: vi.fn(), success: vi.fn() } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as any;
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('renova o token vencido e repete a requisição, sem mandar para o login', () => {
    let body: unknown;
    client.post(`${api}/admin/events/7/checkin`, { token: 'qr' }).subscribe((res) => (body = res));

    http.expectOne(`${api}/admin/events/7/checkin`).flush({}, unauthorized);

    const refresh = http.expectOne(`${api}/auth/refresh`);
    expect(refresh.request.headers.get('Authorization')).toBe('Bearer token-velho');
    refresh.flush({ access_token: 'token-novo', user: { id: 1 }, tenants: [] });

    const retry = http.expectOne(`${api}/admin/events/7/checkin`);
    expect(retry.request.headers.get('Authorization')).toBe('Bearer token-novo');
    retry.flush({ message: 'ok' });

    expect(body).toEqual({ message: 'ok' });
    expect(localStorage.getItem('token')).toBe('token-novo');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('várias requisições com 401 ao mesmo tempo fazem UMA renovação só', () => {
    client.get(`${api}/admin/events/7`).subscribe();
    client.get(`${api}/admin/events/7/participants`).subscribe();

    http.expectOne(`${api}/admin/events/7`).flush({}, unauthorized);
    http.expectOne((r) => r.url === `${api}/admin/events/7/participants`).flush({}, unauthorized);

    // Uma segunda renovação com o token velho (já na blacklist) derrubaria a sessão.
    http.expectOne(`${api}/auth/refresh`).flush({ access_token: 'token-novo' });

    http.expectOne(`${api}/admin/events/7`).flush({});
    http.expectOne((r) => r.url === `${api}/admin/events/7/participants`).flush({});
    expect(navigate).not.toHaveBeenCalled();
  });

  it('manda para o login quando a renovação é recusada (passou da janela de 14 dias)', () => {
    client.get(`${api}/admin/events/7`).subscribe({ error: () => {} });

    http.expectOne(`${api}/admin/events/7`).flush({}, unauthorized);
    http.expectOne(`${api}/auth/refresh`).flush({}, unauthorized);

    expect(localStorage.getItem('token')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('sem rede na renovação, mantém o login (não é sessão vencida)', () => {
    client.get(`${api}/admin/events/7`).subscribe({ error: () => {} });

    http.expectOne(`${api}/admin/events/7`).flush({}, unauthorized);
    http.expectOne(`${api}/auth/refresh`).error(new ProgressEvent('error'), { status: 0 });

    expect(localStorage.getItem('token')).toBe('token-velho');
    expect(navigate).not.toHaveBeenCalled();
  });
});
