import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AdminOrder {
  id: number;
  code: string;
  status: string;
  payment_method: string | null;
  quantity: number;
  total: string;
  platform_fee_amount: string | null;
  mp_fee_amount: string | null;
  buyer_name: string;
  buyer_email: string;
  buyer_document: string;
  paid_at: string | null;
  created_at: string;
  tickets_count: number;
  /** Link de acesso usado no pedido (SDD-codigos-acesso-ingresso §8.4). */
  access_code: { id: number; label: string; code: string } | null;
}

export interface FinancialReport {
  currency: string;
  tickets: { valid: number; paid: number; free: number; courtesy: number; checked_in: number };
  revenue: {
    gross: number;
    mercadopago_fees: number;
    platform_commission: number;
    refunded: number;
    organizer_net: number;
  };
  orders: {
    paid: number; pending: number; refunded: number;
    expired: number; failed: number; pending_review: number;
  };
  average_ticket: number;
  by_batch: Array<{ ticket_type: string; batch: string; quantity: number; revenue: number }>;
  daily: Array<{ date: string; orders: number; tickets: number; revenue: number }>;
}

export interface MercadoPagoStatus {
  configured: boolean;
  connected: boolean;
  mp_user_id: string | null;
  connected_at: string | null;
  token_expires_at: string | null;
  token_expiring_soon: boolean;
  pending_orders: number;
}

/** Vendas, financeiro e conexão do Mercado Pago (SDD-venda-ingressos §7.4, §7.8, §7.9). */
@Injectable({ providedIn: 'root' })
export class SalesAdminService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl + '/admin';

  listOrders(eventId: number, params: { status?: string; search?: string; page?: number } = {}) {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.search) query.set('search', params.search);
    if (params.page) query.set('page', String(params.page));

    return this.http.get<{ data: AdminOrder[]; current_page: number; last_page: number; total: number }>(
      `${this.apiUrl}/events/${eventId}/orders?${query.toString()}`,
    );
  }

  refund(orderId: number, force = false): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/orders/${orderId}/refund`, { force });
  }

  courtesy(eventId: number, payload: {
    ticket_batch_id: number;
    holders: Array<{ name: string; email: string; document: string; phone?: string | null }>;
  }): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/events/${eventId}/orders/courtesy`, payload);
  }

  exportOrders(eventId: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/events/${eventId}/orders/export`, { responseType: 'blob' });
  }

  financial(eventId: number): Observable<FinancialReport> {
    return this.http.get<FinancialReport>(`${this.apiUrl}/events/${eventId}/financial`);
  }

  mercadoPagoStatus(): Observable<MercadoPagoStatus> {
    return this.http.get<MercadoPagoStatus>(`${this.apiUrl}/mercadopago/status`);
  }

  mercadoPagoConnect(): Observable<{ authorization_url: string }> {
    return this.http.get<{ authorization_url: string }>(`${this.apiUrl}/mercadopago/connect`);
  }

  mercadoPagoDisconnect(): Observable<{ message: string; pending_orders_still_payable: number }> {
    return this.http.delete<{ message: string; pending_orders_still_payable: number }>(
      `${this.apiUrl}/mercadopago/disconnect`,
    );
  }
}
