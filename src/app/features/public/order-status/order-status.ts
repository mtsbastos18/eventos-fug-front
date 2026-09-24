import { Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { TicketService } from '../../../core/services/ticket';
import { Order } from '../../../shared/models/ticket';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { QrCodeComponent } from '../../../shared/components/qr-code/qr-code';

/**
 * Situação do pedido — é para cá que o Mercado Pago devolve o comprador
 * (SDD-venda-ingressos §8.1).
 *
 * Enquanto o pedido está pendente a tela se atualiza sozinha: o pagamento por
 * PIX confirma em segundos, e o webhook pode chegar antes ou depois do
 * redirecionamento. Sem o polling, a pessoa ficaria olhando uma tela de
 * "aguardando" já tendo pago.
 */
@Component({
  selector: 'app-order-status',
  imports: [CommonModule, RouterLink, NavbarComponent, QrCodeComponent],
  templateUrl: './order-status.html',
})
export class OrderStatusComponent implements OnInit, OnDestroy {
  private tickets = inject(TicketService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  tenantSlug = '';
  code = '';
  order = signal<Order | null>(null);
  isLoading = signal(true);
  isCancelling = signal(false);
  /** Minutos restantes da reserva, em tempo relativo — não depende de fuso. */
  minutesLeft = signal<number | null>(null);

  private pollTimer?: ReturnType<typeof setInterval>;
  private clockTimer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';
    this.code = this.route.snapshot.paramMap.get('code') ?? '';

    this.load(true);

    // A cada 5 s enquanto pendente. O intervalo é curto porque a janela toda
    // é de 30 minutos e a pessoa está olhando para a tela.
    this.pollTimer = setInterval(() => {
      if (this.order()?.status === 'pending') {
        this.load(false);
      }
    }, 5000);

    this.clockTimer = setInterval(() => this.updateCountdown(), 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.pollTimer);
    clearInterval(this.clockTimer);
  }

  private load(showSpinner: boolean): void {
    if (showSpinner) this.isLoading.set(true);

    this.tickets.getOrder(this.tenantSlug, this.code).subscribe({
      next: (order) => {
        const wasPending = this.order()?.status === 'pending';
        this.order.set(order);
        this.isLoading.set(false);
        this.updateCountdown();

        if (wasPending && order.status === 'paid') {
          this.toastr.success('Pagamento confirmado! Seus ingressos foram enviados por e-mail.');
        }
      },
      error: () => {
        this.isLoading.set(false);
        this.toastr.error('Pedido não encontrado.');
        this.router.navigate(['/e', this.tenantSlug]);
      },
    });
  }

  /**
   * Conta o tempo restante, em vez de mostrar o horário de expiração.
   *
   * A aplicação roda em UTC e o comprador não: mostrar "expira às 22:43" daria
   * um horário que não é o dele. "Expira em 12 minutos" é sempre verdade.
   */
  private updateCountdown(): void {
    const order = this.order();

    if (!order?.expires_at || order.status !== 'pending') {
      this.minutesLeft.set(null);
      return;
    }

    const diffMs = new Date(order.expires_at).getTime() - Date.now();
    this.minutesLeft.set(diffMs > 0 ? Math.ceil(diffMs / 60000) : 0);
  }

  /** Caso de borda C4: reoferece a MESMA cobrança, não cria outra. */
  payAgain(): void {
    const url = this.order()?.checkout_url;
    if (url) {
      window.location.href = url;
    }
  }

  cancel(): void {
    this.isCancelling.set(true);

    this.tickets.cancelOrder(this.tenantSlug, this.code).subscribe({
      next: (order) => {
        this.order.set(order);
        this.isCancelling.set(false);
        this.toastr.info('Pedido cancelado. Os ingressos voltaram a ficar disponíveis.');
      },
      error: (err) => {
        this.isCancelling.set(false);
        this.toastr.error(err?.error?.message ?? 'Não foi possível cancelar.');
      },
    });
  }

  isPaid(): boolean {
    const status = this.order()?.status;
    return status === 'paid' || status === 'paid_pending_review';
  }
}
