import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface TicketBatchAdmin {
  id: number;
  ticket_type_id: number;
  name: string;
  price: string;
  quantity: number;
  quantity_sold: number;
  quantity_reserved: number;
  available: number;
  status_value: string;
  status_label: string;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  sort_order: number;
}

export type TicketTypeVisibility = 'public' | 'restricted';

export type AccessCodeStatus = 'valid' | 'inactive' | 'expired' | 'exhausted';

/** Link de acesso de tipo restrito (SDD-codigos-acesso-ingresso §6.2). */
export interface TicketAccessCodeAdmin {
  id: number;
  ticket_type_id: number;
  code: string;
  label: string;
  /** Nulo = sem limite próprio; o teto é o lote. */
  max_uses: number | null;
  expires_at: string | null;
  is_active: boolean;
  used_count: number;
  remaining: number | null;
  status: AccessCodeStatus;
}

export interface TicketTypeAdmin {
  id: number;
  event_id: number;
  name: string;
  description: string | null;
  visibility: TicketTypeVisibility;
  min_per_order: number;
  max_per_order: number;
  is_active: boolean;
  sort_order: number;
  batches: TicketBatchAdmin[];
  access_codes: TicketAccessCodeAdmin[];
}

/** Catálogo de ingressos no painel do organizador (SDD-venda-ingressos §7.2). */
@Injectable({ providedIn: 'root' })
export class TicketAdminService {
  private http = inject(HttpClient);
  private apiUrl = environment.apiUrl + '/admin';

  listTypes(eventId: number): Observable<TicketTypeAdmin[]> {
    return this.http.get<TicketTypeAdmin[]>(`${this.apiUrl}/events/${eventId}/ticket-types`);
  }

  createType(eventId: number, payload: Partial<TicketTypeAdmin>): Observable<TicketTypeAdmin> {
    return this.http.post<TicketTypeAdmin>(`${this.apiUrl}/events/${eventId}/ticket-types`, payload);
  }

  updateType(typeId: number, payload: Partial<TicketTypeAdmin>): Observable<TicketTypeAdmin> {
    return this.http.put<TicketTypeAdmin>(`${this.apiUrl}/ticket-types/${typeId}`, payload);
  }

  deleteType(typeId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/ticket-types/${typeId}`);
  }

  createBatch(typeId: number, payload: Partial<TicketBatchAdmin>): Observable<TicketBatchAdmin> {
    return this.http.post<TicketBatchAdmin>(`${this.apiUrl}/ticket-types/${typeId}/batches`, payload);
  }

  updateBatch(batchId: number, payload: Partial<TicketBatchAdmin>): Observable<TicketBatchAdmin> {
    return this.http.put<TicketBatchAdmin>(`${this.apiUrl}/ticket-batches/${batchId}`, payload);
  }

  deleteBatch(batchId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/ticket-batches/${batchId}`);
  }

  createAccessCode(typeId: number, payload: Partial<TicketAccessCodeAdmin>): Observable<TicketAccessCodeAdmin> {
    return this.http.post<TicketAccessCodeAdmin>(`${this.apiUrl}/ticket-types/${typeId}/access-codes`, payload);
  }

  updateAccessCode(codeId: number, payload: Partial<TicketAccessCodeAdmin>): Observable<TicketAccessCodeAdmin> {
    return this.http.put<TicketAccessCodeAdmin>(`${this.apiUrl}/access-codes/${codeId}`, payload);
  }

  deleteAccessCode(codeId: number): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/access-codes/${codeId}`);
  }

  /** Virada manual do lote (decisão D7): vence data e saldo. */
  toggleBatch(batchId: number): Observable<TicketBatchAdmin> {
    return this.http.post<TicketBatchAdmin>(`${this.apiUrl}/ticket-batches/${batchId}/toggle`, {});
  }
}
