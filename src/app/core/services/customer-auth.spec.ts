import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { CustomerAuthService } from './customer-auth';

/**
 * Regressão de 2026-09-25: depois do login, o usuário voltava para a tela de
 * entrar em vez de seguir para o checkout.
 *
 * Causa: `isAuthenticated` era um `computed` que lia o localStorage direto.
 * Um computed sem dependência reativa é avaliado UMA vez e fica em cache para
 * sempre — calculava `false` na abertura da página e nunca mais recalculava,
 * então o guard do checkout continuava recusando depois do login.
 *
 * O compilador não vê esse erro, e a tela some sem mensagem nenhuma. Daí o
 * teste.
 */
describe('CustomerAuthService', () => {
  let service: CustomerAuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(CustomerAuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  function respondToLogin(): void {
    const req = http.expectOne((r) => r.url.endsWith('/customer/auth/verify-code'));
    req.flush({
      access_token: 'token-do-participante',
      token_type: 'bearer',
      expires_in: 3600,
      customer: {
        id: 1,
        name: 'Ana',
        email: 'ana@example.com',
        document: '11122233344',
        phone: null,
        email_verified_at: null,
      },
    });
  }

  it('reflete a autenticação imediatamente após o login', () => {
    // O serviço é instanciado sem token — é quando o computed quebrado
    // congelava em `false`.
    expect(service.isAuthenticated()).toBe(false);

    service.verifyCode('ana@example.com', '123456').subscribe();
    respondToLogin();

    // Sem o token como sinal, isto continuaria `false` e o guard do checkout
    // devolveria o usuário para a tela de entrar.
    expect(service.isAuthenticated()).toBe(true);
    expect(service.getToken()).toBe('token-do-participante');
  });

  it('reflete a saída imediatamente após o logout', () => {
    service.verifyCode('ana@example.com', '123456').subscribe();
    respondToLogin();
    expect(service.isAuthenticated()).toBe(true);

    service.logout();
    http.expectOne((r) => r.url.endsWith('/customer/auth/logout')).flush({});

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();
  });

  it('o primeiro passo só consulta o e-mail, sem abrir sessão', () => {
    let status = '';
    service.start('ana@example.com', 'empresa-teste').subscribe((res) => (status = res.status));

    const req = http.expectOne((r) => r.url.endsWith('/customer/auth/start'));
    expect(req.request.body).toEqual({ email: 'ana@example.com', tenant_slug: 'empresa-teste' });
    req.flush({ status: 'code_sent' });

    expect(status).toBe('code_sent');
    expect(service.isAuthenticated()).toBe(false);
  });

  it('guarda e consome a intenção uma única vez', () => {
    // É o que leva o comprador de volta ao checkout depois de entrar.
    service.rememberIntent('/e/empresa-teste/checkout');

    expect(service.consumeIntent()).toBe('/e/empresa-teste/checkout');
    expect(service.consumeIntent()).toBeNull();
  });

  it('usa uma chave de storage distinta da do admin', () => {
    // Um organizador testando a própria loja fica logado nos dois mundos.
    service.verifyCode('ana@example.com', '123456').subscribe();
    respondToLogin();

    expect(localStorage.getItem('storia_customer_token')).toBe('token-do-participante');
    expect(localStorage.getItem('token')).toBeNull();
  });
});
