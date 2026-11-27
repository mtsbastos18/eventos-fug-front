/** Conta do participante — global na plataforma (SDD-venda-ingressos, decisão D2). */
export interface Customer {
  id: number;
  name: string;
  email: string;
  document: string;
  phone: string | null;
  email_verified_at: string | null;
}

export interface CustomerAuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  customer: Customer;
}

export interface CustomerRegisterPayload {
  name: string;
  email: string;
  document: string;
  phone?: string | null;
  /** Só para o e-mail de verificação citar onde a conta nasceu (decisão D11). */
  tenant_slug?: string;
}

/** `code_sent`: a conta existe e o código foi enviado. `register`: e-mail sem conta. */
export interface CustomerStartResponse {
  status: 'code_sent' | 'register';
  message?: string;
}
