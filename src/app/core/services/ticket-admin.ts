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

export interface TicketTypeAdmin {
  id: number;
  event_id: number;
  name: string;
  description: string | null;
  min_per_order: number;
  max_per_order: number;
  is_active: boolean;
  sort_order: number;
  batches: TicketBatchAdmin[];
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

  /** Virada manual do lote (decisão D7): vence data e saldo. */
  toggleBatch(batchId: number): Observable<TicketBatchAdmin> {
    return this.http.post<TicketBatchAdmin>(`${this.apiUrl}/ticket-batches/${batchId}/toggle`, {});
  }
}
