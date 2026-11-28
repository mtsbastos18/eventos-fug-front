import { Component, inject, input, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { TicketService } from '../../../core/services/ticket';
import { TicketCartService, CartLine } from '../../../core/services/ticket-cart';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { TicketShowcase, TicketTypeOffer } from '../../../shared/models/ticket';

/**
 * Vitrine de ingressos dentro da página do evento (SDD-venda-ingressos §8.1).
 *
 * Pública: quem ainda não tem conta precisa ver preço antes de decidir. A conta
 * só é exigida quando ele clica em comprar.
 */
@Component({
  selector: 'app-ticket-showcase',
  imports: [CommonModule],
  templateUrl: './ticket-showcase.html',
})
export class TicketShowcaseComponent implements OnInit {
  readonly tenantSlug = input.required<string>();
  readonly eventId = input.required<number>();

  private tickets = inject(TicketService);
  private cart = inject(TicketCartService);
  private customerAuth = inject(CustomerAuthService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private toastr = inject(ToastrService);

  /** `?acesso=` do link enviado ao patrocinador (SDD-codigos-acesso-ingresso §8.3). */
  accessCode: string | null = null;

  showcase = signal<TicketShowcase | null>(null);
  isLoading = signal(true);
  selection = signal<Record<number, number>>({});

  ngOnInit(): void {
    this.accessCode = this.route.snapshot.queryParamMap.get('acesso')?.trim() || null;

    this.tickets.showcase(this.tenantSlug(), this.eventId(), this.accessCode).subscribe({
      next: (data) => {
        this.showcase.set(data);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  quantityFor(offer: TicketTypeOffer): number {
    return this.selection()[offer.id] ?? 0;
  }

  /** O teto já vem calculado do servidor: menor entre o do tipo e o saldo do lote. */
  maxFor(offer: TicketTypeOffer): number {
    return offer.current_batch?.max_per_order ?? 0;
  }

  increment(offer: TicketTypeOffer): void {
    const current = this.quantityFor(offer);
    if (current >= this.maxFor(offer)) return;
    this.selection.update((s) => ({ ...s, [offer.id]: current + 1 }));
  }

  decrement(offer: TicketTypeOffer): void {
    const current = this.quantityFor(offer);
    if (current <= 0) return;
    this.selection.update((s) => ({ ...s, [offer.id]: current - 1 }));
  }

  /**
   * Aparência do cartão conforme o estado.
   *
   * Num método, e não em várias ligações `[class.x]`: duas ligações para a
   * mesma classe se atropelam.
   */
  cardClasses(offer: TicketTypeOffer): string {
    if (!offer.current_batch) {
      return 'bg-zinc-50/60 opacity-70';
    }

    return this.quantityFor(offer) > 0 ? 'bg-primary-soft/40' : '';
  }

  /** O aviso de pagamento via PIX só faz sentido se há ingresso pago à venda. */
  hasPaidOffers(data: TicketShowcase): boolean {
    return data.ticket_types.some((offer) => offer.current_batch && !offer.current_batch.is_free);
  }

  total(): number {
    const data = this.showcase();
    if (!data) return 0;

    return data.ticket_types.reduce((sum, offer) => {
      const price = Number(offer.current_batch?.price ?? 0);
      return sum + price * this.quantityFor(offer);
    }, 0);
  }

  totalQuantity(): number {
    return Object.values(this.selection()).reduce((sum, n) => sum + n, 0);
  }

  proceed(): void {
    const data = this.showcase();
    if (!data || this.totalQuantity() === 0) return;

    const lines: CartLine[] = data.ticket_types
      .filter((offer) => this.quantityFor(offer) > 0 && offer.current_batch)
      .map((offer) => ({
        batchId: offer.current_batch!.id,
        typeId: offer.id,
        typeName: offer.name,
        batchName: offer.current_batch!.name,
        unitPrice: Number(offer.current_batch!.price),
        quantity: this.quantityFor(offer),
      }));

    // A seleção é gravada ANTES de checar o login: é ela que sobrevive ao
    // desvio para a tela de entrar.
    this.cart.set({
      tenantSlug: this.tenantSlug(),
      eventId: data.event.id,
      eventTitle: data.event.title,
      lines,
      // Só vale guardar código que destravou algo: código ruim só atrapalharia o pedido.
      accessCode: data.access_code?.status === 'valid' ? this.accessCode : null,
    });

    const checkoutUrl = `/e/${this.tenantSlug()}/checkout`;

    if (!this.customerAuth.ensureValidSession()) {
      this.customerAuth.rememberIntent(checkoutUrl);
      this.toastr.info('Entre ou crie sua conta para concluir a compra.');
      this.router.navigate(['/e', this.tenantSlug(), 'entrar']);
      return;
    }

    this.router.navigateByUrl(checkoutUrl);
  }
}
