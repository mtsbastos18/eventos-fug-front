/** Vitrine e compra de ingressos (SDD-venda-ingressos §7.3 e §8.1). */

export type BatchStatus = 'a_venda' | 'esgotado' | 'agendado' | 'encerrado' | 'inativo';

export interface CurrentBatch {
  id: number;
  name: string;
  price: string;
  is_free: boolean;
  available: number;
  /** Já vem limitado pelo saldo do lote — não repetir a conta no front. */
  max_per_order: number;
  ends_at: string | null;
}

export interface NextBatch {
  name: string;
  price: string;
  starts_at: string | null;
}

export interface TicketTypeOffer {
  id: number;
  name: string;
  description: string | null;
  min_per_order: number;
  max_per_order: number;
  status: BatchStatus;
  status_label: string;
  current_batch: CurrentBatch | null;
  next_batch: NextBatch | null;
}

/**
 * Resultado do `?acesso=` na vitrine (SDD-codigos-acesso-ingresso §7.3).
 * Código ruim não traz `label` nem `ticket_type_id`: não revela o que destravaria.
 */
export interface ShowcaseAccessCode {
  status: 'valid' | 'invalid' | 'inactive' | 'expired' | 'exhausted';
  message?: string;
  label?: string;
  ticket_type_id?: number;
  remaining?: number | null;
}

export interface TicketShowcase {
  event: { id: number; title: string; slug: string; date: string; sells_tickets: boolean };
  ticket_types: TicketTypeOffer[];
  has_tickets_on_sale: boolean;
  /** Nada público à venda, mas há ingresso por link: mostra "Inscrições por convite". */
  has_restricted_offers: boolean;
  access_code: ShowcaseAccessCode | null;
}

export interface TicketHolderInput {
  name: string;
  email: string;
  document: string;
  phone: string;
  /** Impressos na etiqueta de credenciamento — por isso obrigatórios. */
  company: string;
  position: string;
  city: string;
  additional_info?: string | null;
}

export interface OrderItemInput {
  ticket_batch_id: number;
  holders: TicketHolderInput[];
}

export type OrderStatus =
  | 'pending' | 'paid' | 'paid_pending_review' | 'expired'
  | 'cancelled' | 'refunded' | 'failed' | 'charged_back';

export interface OrderTicket {
  code: string;
  status: string;
  holder_name: string;
  /** Só existe depois de confirmado — antes não há o que credenciar. */
  qr_token: string | null;
}

export interface Order {
  code: string;
  status: OrderStatus;
  status_label: string;
  payment_method: string | null;
  quantity: number;
  total: string;
  expires_at: string | null;
  paid_at: string | null;
  requires_checkout: boolean;
  checkout_url: string | null;
  event: { id: number; title: string; slug: string; date: string } | null;
  items: Array<{
    ticket_type_id: number;
    ticket_batch_id: number;
    unit_price: string;
    quantity: number;
    subtotal: string;
  }>;
  tickets: OrderTicket[];
}

export interface MyTicket {
  code: string;
  /** Nulo enquanto o ingresso não for válido (pedido em revisão, estornado...). */
  qr_token: string | null;
  status: string;
  holder_name: string;
  order_code: string;
  event: { id: number; title: string; slug: string; date: string; location: string } | null;
  tenant: { name: string; slug: string } | null;
}

/**
 * Linha de "meus pedidos" (`GET /my/orders`). Vem do model cru, não do
 * `present()` da tela do pedido — por isso não tem `checkout_url` nem itens.
 */
export interface MyOrder {
  code: string;
  status: OrderStatus;
  quantity: number;
  total: string;
  expires_at: string | null;
  created_at: string;
  event: { id: number; title: string; slug: string; date: string } | null;
  tenant: { name: string; slug: string } | null;
}
