import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { TicketService } from '../../../core/services/ticket';
import { MyOrder, MyTicket } from '../../../shared/models/ticket';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { QrCodeComponent } from '../../../shared/components/qr-code/qr-code';

/**
 * Ingressos da conta (SDD-venda-ingressos §8.1, decisão D2).
 *
 * A conta é da plataforma, mas a lista mostra só os ingressos do cliente da URL
 * — o backend filtra pelo tenant do path.
 */
@Component({
  selector: 'app-my-tickets',
  imports: [CommonModule, RouterLink, NavbarComponent, QrCodeComponent],
  templateUrl: './my-tickets.html',
})
export class MyTicketsComponent implements OnInit {
  private tickets = inject(TicketService);
  private customerAuth = inject(CustomerAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  tenantSlug = '';
  isLoading = signal(true);
  all = signal<MyTicket[]>([]);
  pendingOrders = signal<MyOrder[]>([]);
  needsVerification = this.customerAuth.needsEmailVerification;
  customer = this.customerAuth.currentCustomer;


  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';

    this.tickets.myTickets(this.tenantSlug).subscribe({
      next: (tickets) => {
        this.all.set(tickets);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });

    // Pedido pago só vira ingresso depois de confirmado. Sem esta lista, quem
    // fechou o Mercado Pago sem pagar perdia o caminho de volta para a cobrança
    // — a tela do pedido só era alcançável pelo link do próprio checkout.
    this.tickets.myOrders(this.tenantSlug).subscribe({
      next: (res) => this.pendingOrders.set(res.data.filter((order) => this.isPayable(order))),
    });
  }

  /** O backend expira a reserva a cada poucos minutos; aqui não esperamos por ele. */
  private isPayable(order: MyOrder): boolean {
    return order.status === 'pending'
      && (!order.expires_at || new Date(order.expires_at).getTime() > Date.now());
  }

  minutesLeft(order: MyOrder): number | null {
    if (!order.expires_at) return null;
    return Math.max(1, Math.ceil((new Date(order.expires_at).getTime() - Date.now()) / 60000));
  }

  resendVerification(): void {
    this.customerAuth.resendVerification().subscribe({
      next: (res) => this.toastr.success(res.message),
      error: (err) => this.toastr.error(err?.error?.message ?? 'Não foi possível reenviar.'),
    });
  }

  logout(): void {
    this.customerAuth.logout();
    this.toastr.info('Sessão encerrada.');
    // A tela é protegida pelo customerGuard, que só roda na navegação: sem
    // sair daqui, a lista de ingressos continuaria à mostra depois do logout.
    this.router.navigate(['/e', this.tenantSlug]);
  }
}
