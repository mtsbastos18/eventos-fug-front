import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  Customer,
  CustomerAuthResponse,
  CustomerRegisterPayload,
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
  private readonly token = signal<string | null>(
    localStorage.getItem(CustomerAuthService.TOKEN_KEY),
  );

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

  login(credentials: { email: string; password: string }): Observable<CustomerAuthResponse> {
    return this.http
      .post<CustomerAuthResponse>(`${this.baseUrl}/auth/login`, credentials)
      .pipe(tap((res) => this.store(res)));
  }

  logout(): void {
    // O logout local não espera a API: se a rede falhar, o usuário não pode
    // ficar preso numa sessão que ele pediu para encerrar.
    this.http.post(`${this.baseUrl}/auth/logout`, {}).subscribe({ error: () => {} });
    this.clear();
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

  forgotPassword(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/forgot-password`, { email });
  }

  resetPassword(payload: {
    token: string;
    email: string;
    password: string;
    password_confirmation: string;
  }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.baseUrl}/auth/reset-password`, payload);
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

  private store(res: CustomerAuthResponse): void {
    localStorage.setItem(CustomerAuthService.TOKEN_KEY, res.access_token);
    this.token.set(res.access_token);
    this.cacheCustomer(res.customer);
  }

  private cacheCustomer(customer: Customer): void {
    localStorage.setItem(CustomerAuthService.CUSTOMER_KEY, JSON.stringify(customer));
    this.currentCustomer.set(customer);
  }

  private clear(): void {
    localStorage.removeItem(CustomerAuthService.TOKEN_KEY);
    localStorage.removeItem(CustomerAuthService.CUSTOMER_KEY);
    this.token.set(null);
    this.currentCustomer.set(null);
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
