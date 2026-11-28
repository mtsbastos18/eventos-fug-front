import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Customer,
  CustomerAuthResponse,
  CustomerRegisterPayload,
  CustomerStartResponse,
} from '../../shared/models/customer';

/**
 * Conta do participante (SDD-venda-ingressos §7.1 e §8.3, decisão D2).
 *
 * Totalmente separada do `AuthService` do admin. A chave de storage é outra de
 * propósito: um organizador testando a própria loja fica logado nos dois
 * mundos ao mesmo tempo, e uma chave só faria um derrubar o outro.
 *
 * A conta é da PLATAFORMA: vale em qualquer cliente, e a sessão sobrevive à
 * navegação entre tenants.
 */
@Injectable({ providedIn: 'root' })
export class CustomerAuthService {
  /** Não é `token`: essa é a do admin. */
  static readonly TOKEN_KEY = 'storia_customer_token';
  private static readonly CUSTOMER_KEY = 'storia_customer';
  /** Para onde voltar depois de entrar, quando o login interrompeu uma compra. */
  private static readonly INTENT_KEY = 'storia_customer_intent';

  private http = inject(HttpClient);
  private baseUrl = environment.apiUrl + '/customer';

  /**
   * O token precisa ser um SINAL, não uma leitura direta do localStorage.
   *
   * `isAuthenticated` é um `computed`, e um computed sem nenhuma dependência
   * reativa é avaliado uma vez e fica em cache para sempre. Lendo o
   * localStorage direto, ele calculava `false` na abertura da página e nunca
   * mais recalculava: depois do login o guard continuava vendo `false` e
   * devolvia o usuário para a tela de entrar, no meio da compra.
   */
  private readonly token = signal<string | null>(CustomerAuthService.readStoredToken());

  readonly currentCustomer = signal<Customer | null>(this.readCached());
  readonly isAuthenticated = computed(() => !!this.token());
  readonly needsEmailVerification = computed(() => {
    const customer = this.currentCustomer();
    return !!customer && !customer.email_verified_at;
  });

  register(payload: CustomerRegisterPayload): Observable<CustomerAuthResponse> {
    return this.http
      .post<CustomerAuthResponse>(`${this.baseUrl}/auth/register`, payload)
      .pipe(tap((res) => this.store(res)));
  }

  /**
   * Primeiro passo da entrada, sem senha: se o e-mail tem conta, o backend
   * manda o código de acesso; se não tem, a tela segue para o cadastro.
   */
  start(email: string, tenantSlug?: string): Observable<CustomerStartResponse> {
    return this.http.post<CustomerStartResponse>(`${this.baseUrl}/auth/start`, {
      email,
      tenant_slug: tenantSlug || null,
    });
  }

  verifyCode(email: string, code: string): Observable<CustomerAuthResponse> {
    return this.http
      .post<CustomerAuthResponse>(`${this.baseUrl}/auth/verify-code`, { email, code })
      .pipe(tap((res) => this.store(res)));
  }

  logout(): void {
    // O logout local não espera a API: se a rede falhar, o usuário não pode
    // ficar preso numa sessão que ele pediu para encerrar.
    //
    // Sem token não há o que revogar, e a rota exige `auth:customer`: o POST
    // voltaria 401 à toa.
    if (this.token()) {
      this.http.post(`${this.baseUrl}/auth/logout`, {}).subscribe({ error: () => {} });
    }
    this.clearSession();
  }

  /**
   * Encerra só a sessão local, sem falar com a API.
   *
   * É o que o interceptor usa num 401: o token já foi recusado, e chamar
   * `logout()` dali dispararia um POST que também volta 401 — que chamava
   * `logout()` de novo, em loop, e ainda revogava o token de um login novo
   * feito no meio do caminho.
   */
  clearSession(): void {
    localStorage.removeItem(CustomerAuthService.TOKEN_KEY);
    localStorage.removeItem(CustomerAuthService.CUSTOMER_KEY);
    this.token.set(null);
    this.currentCustomer.set(null);
  }

  me(): Observable<Customer> {
    return this.http
      .get<Customer>(`${this.baseUrl}/auth/me`)
      .pipe(tap((customer) => this.currentCustomer.set(customer)));
  }

  updateProfile(payload: Partial<Customer>): Observable<Customer> {
    return this.http
      .put<Customer>(`${this.baseUrl}/profile`, payload)
      .pipe(tap((customer) => this.cacheCustomer(customer)));
  }

  verifyEmail(email: string, token: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/verify-email`, { email, token });
  }

  resendVerification(): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/resend-verification`, {});
  }

  getToken(): string | null {
    return this.token();
  }

  /**
   * Confere se a sessão do participante ainda serve para chamar a API, e a
   * encerra localmente se não servir.
   *
   * `isAuthenticated` só sabe que EXISTE um token. Isso deixava passar um token
   * vencido (o JWT dura `JWT_TTL`, e o front não renova) até o checkout, onde
   * o pedido voltava 401 com o "Unauthenticated." cru do Laravel. Quem estava
   * com o painel admin aberto no mesmo navegador achava que já estava logado.
   * Barrar aqui manda a pessoa para a tela de entrar ANTES de ela preencher
   * os dados dos ingressos.
   */
  ensureValidSession(): boolean {
    const token = this.token();
    if (token && CustomerAuthService.isUsableToken(token)) {
      return true;
    }
    if (token) {
      this.clearSession();
    }
    return false;
  }

  /**
   * Guarda para onde voltar depois do login.
   *
   * Sem isto, quem clica em "comprar" sem estar logado perde a seleção de
   * ingressos no caminho — e é justamente o momento em que ele estava
   * decidido a comprar.
   */
  rememberIntent(url: string): void {
    localStorage.setItem(CustomerAuthService.INTENT_KEY, url);
  }

  consumeIntent(): string | null {
    const intent = localStorage.getItem(CustomerAuthService.INTENT_KEY);
    localStorage.removeItem(CustomerAuthService.INTENT_KEY);
    return intent;
  }

  /** Token guardado, descartando na largada um que já não serve. */
  private static readStoredToken(): string | null {
    const token = localStorage.getItem(CustomerAuthService.TOKEN_KEY);
    if (token && !CustomerAuthService.isUsableToken(token)) {
      localStorage.removeItem(CustomerAuthService.TOKEN_KEY);
      localStorage.removeItem(CustomerAuthService.CUSTOMER_KEY);
      return null;
    }
    return token;
  }

  /**
   * Token de participante e ainda dentro da validade (com folga, para não
   * vencer no meio da requisição).
   *
   * Só lê o payload: a assinatura quem confere é o backend. O objetivo aqui
   * é evitar uma ida à API fadada ao 401, não decidir sozinho quem entra.
   * O `typ` recusa um token de admin parado na chave errada.
   */
  private static isUsableToken(token: string): boolean {
    try {
      const part = token.split('.')[1];
      if (!part) return false;
      const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
      const payload = JSON.parse(json) as { exp?: number; typ?: string };

      if (payload.typ && payload.typ !== 'customer') return false;
      if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now() + 30_000) return false;
      return true;
    } catch {
      return false;
    }
  }

  private store(res: CustomerAuthResponse): void {
    localStorage.setItem(CustomerAuthService.TOKEN_KEY, res.access_token);
    this.token.set(res.access_token);
    this.cacheCustomer(res.customer);
  }

  private cacheCustomer(customer: Customer): void {
    localStorage.setItem(CustomerAuthService.CUSTOMER_KEY, JSON.stringify(customer));
    this.currentCustomer.set(customer);
  }

  private readCached(): Customer | null {
    const raw = localStorage.getItem(CustomerAuthService.CUSTOMER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Customer;
    } catch {
      return null;
    }
  }
}
