import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { User } from '../../shared/models/user';
import { TenantMembership } from '../../shared/models/tenant';
import { BehaviorSubject, Observable, finalize, map, shareReplay, tap } from 'rxjs';

export interface LoginResponse {
  access_token?: string;
  token?: string;
  user?: User;
  tenants?: TenantMembership[];
  [key: string]: unknown;
}

/** '1' = manter conectado (token no localStorage), '0' = só esta sessão do navegador. */
const REMEMBER_KEY = 'remember-login';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl + '/auth';

  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  constructor() {
    const user = localStorage.getItem('user');
    if (user) {
      this.currentUserSubject.next(JSON.parse(user));
    }
  }

  /**
   * @param remember "Manter conectado": true guarda o token no localStorage (sobrevive
   * a fechar o navegador e renova por até 14 dias); false guarda no sessionStorage
   * (a sessão termina ao fechar o navegador). Não vai para a API.
   */
  login(credentials: { email: string; password: string }, remember = true): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/login`, credentials).pipe(
      tap((res) => {
        this.setRemember(remember);
        // Verifica diferentes formatos comuns de retorno de API
        const token = res?.token || res?.access_token || (res as any)?.data?.token;
        const user = res?.user || (res as any)?.data?.user;

        if (token) {
          this.setToken(token);
          if (user) {
            localStorage.setItem('user', JSON.stringify(user));
            this.currentUserSubject.next(user);
          }
          if (res?.tenants) {
            localStorage.setItem('tenants', JSON.stringify(res.tenants));
          }
        } else {
          console.warn('Login bem-sucedido, mas o token não foi encontrado na resposta da API:', res);
        }
      }),
    );
  }

  logout() {
    localStorage.removeItem('token');
    sessionStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('tenant');
    localStorage.removeItem('tenants');
    this.currentUserSubject.next(null);
  }

  /** Renovação em andamento — várias requisições com 401 ao mesmo tempo esperam a mesma. */
  private refreshInFlight: Observable<string> | null = null;

  /**
   * Troca o token (mesmo vencido) por um novo. O backend aceita token vencido
   * dentro da janela de renovação (14 dias); depois disso, só logando de novo.
   *
   * Uma renovação por vez: o token antigo vai para a blacklist no servidor, então
   * duas renovações paralelas com o mesmo token fariam a segunda falhar e
   * derrubar a sessão que a primeira acabou de salvar.
   */
  refreshToken(): Observable<string> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.http.post<LoginResponse>(`${this.apiUrl}/refresh`, {}).pipe(
        map((res) => {
          const token = res?.access_token || res?.token;
          if (!token) {
            throw new Error('Renovação sem token na resposta.');
          }
          this.setToken(token);
          if (res.user) {
            localStorage.setItem('user', JSON.stringify(res.user));
            this.currentUserSubject.next(res.user);
          }
          if (res.tenants) {
            localStorage.setItem('tenants', JSON.stringify(res.tenants));
          }
          return token;
        }),
        finalize(() => (this.refreshInFlight = null)),
        shareReplay(1),
      );
    }
    return this.refreshInFlight;
  }

  /** Onde o token fica: escolhido no login ("Manter conectado") e mantido nas renovações. */
  private tokenStorage(): Storage {
    return localStorage.getItem(REMEMBER_KEY) === '0' ? sessionStorage : localStorage;
  }

  private setRemember(remember: boolean): void {
    localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
    // Tira o token do outro lugar para não sobrar sessão antiga.
    (remember ? sessionStorage : localStorage).removeItem('token');
  }

  /** Preferência do último login (padrão: manter conectado). */
  rememberLogin(): boolean {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  }

  setToken(token: string): void {
    this.tokenStorage().setItem('token', token);
  }

  getToken(): string | null {
    return this.tokenStorage().getItem('token');
  }

  isAuthenticated(): boolean {
    return !!this.getToken();
  }

  isMaster(): boolean {
    return !!this.currentUserSubject.value?.is_master;
  }

  setPassword(payload: {
    token: string;
    email: string;
    password: string;
    password_confirmation: string;
  }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/set-password`, payload);
  }
}
