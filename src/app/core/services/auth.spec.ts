import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { AuthService } from './auth';

describe('AuthService', () => {
  let service: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  function login(remember: boolean, token = 'tok-1') {
    service.login({ email: 'a@b.com', password: 'secret1' }, remember).subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/auth/login'));
    // A preferência não vai para a API.
    expect(req.request.body).toEqual({ email: 'a@b.com', password: 'secret1' });
    req.flush({ access_token: token, user: { id: 1 }, tenants: [] });
  }

  it('manter conectado: token no localStorage', () => {
    login(true);
    expect(localStorage.getItem('token')).toBe('tok-1');
    expect(sessionStorage.getItem('token')).toBeNull();
    expect(service.getToken()).toBe('tok-1');
    expect(service.rememberLogin()).toBe(true);
  });

  it('sem manter conectado: token só no sessionStorage, inclusive após renovar', () => {
    login(false);
    expect(localStorage.getItem('token')).toBeNull();
    expect(sessionStorage.getItem('token')).toBe('tok-1');
    expect(service.rememberLogin()).toBe(false);

    service.refreshToken().subscribe();
    http.expectOne((r) => r.url.endsWith('/auth/refresh')).flush({ access_token: 'tok-2' });
    expect(sessionStorage.getItem('token')).toBe('tok-2');
    expect(localStorage.getItem('token')).toBeNull();
  });

  it('trocar de opção apaga o token do outro lugar; logout limpa os dois', () => {
    login(true, 'antigo');
    login(false, 'novo');
    expect(localStorage.getItem('token')).toBeNull();
    expect(service.getToken()).toBe('novo');

    service.logout();
    expect(service.getToken()).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
  });
});
