import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MyOrder, MyTicket, Order, OrderItemInput, TicketShowcase } from '../../shared/models/ticket';

/** Vitrine e compra de ingressos, do lado do participante (SDD-venda-ingressos §7.3). */
@Injectable({ providedIn: 'root' })
export class TicketService {
  private http = inject(HttpClient);

  private publicBase(tenantSlug: string): string {
    return `${environment.apiUrl}/t/${tenantSlug}`;
  }

  /** Pública: quem ainda não tem conta precisa ver preço antes de decidir. */
  showcase(tenantSlug: string, eventIdentifier: string | number, accessCode?: string | null): Observable<TicketShowcase> {
    return this.http.get<TicketShowcase>(
      `${this.publicBase(tenantSlug)}/events/${eventIdentifier}/tickets`,
      { params: accessCode ? { acesso: accessCode } : {} },
    );
  }

  createOrder(
    tenantSlug: string,
    eventId: number,
    items: OrderItemInput[],
    accessCode?: string | null,
  ): Observable<Order> {
    return this.http.post<Order>(`${this.publicBase(tenantSlug)}/orders`, {
      event_id: eventId,
      items,
      // Destrava o ingresso restrito (SDD-codigos-acesso-ingresso §7.4).
      ...(accessCode ? { access_code: accessCode } : {}),
    });
  }

  getOrder(tenantSlug: string, code: string): Observable<Order> {
    return this.http.get<Order>(`${this.publicBase(tenantSlug)}/orders/${code}`);
  }

  cancelOrder(tenantSlug: string, code: string): Observable<Order> {
    return this.http.post<Order>(`${this.publicBase(tenantSlug)}/orders/${code}/cancel`, {});
  }

  /** Cruza clientes: a conta é global (decisão D2). */
  myTickets(tenantSlug: string): Observable<MyTicket[]> {
    return this.http.get<MyTicket[]>(`${this.publicBase(tenantSlug)}/my/tickets`);
  }

  myOrders(tenantSlug: string): Observable<{ data: MyOrder[] }> {
    return this.http.get<{ data: MyOrder[] }>(`${this.publicBase(tenantSlug)}/my/orders`);
  }
}
