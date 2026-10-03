import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { TicketService } from '../../../core/services/ticket';
import { MyTicket } from '../../../shared/models/ticket';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { QrCodeComponent } from '../../../shared/components/qr-code/qr-code';

/**
 * Ingressos da conta (SDD-venda-ingressos §8.1, decisão D2).
 *
 * A conta é da plataforma: a lista cruza clientes de propósito. Quem comprou em
 * dois organizadores diferentes vê tudo num lugar só — e por isso os ingressos
 * aparecem agrupados por organizador, senão a lista vira uma sopa sem contexto.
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
  needsVerification = this.customerAuth.needsEmailVerification;
  customer = this.customerAuth.currentCustomer;

  readonly byTenant = computed(() => {
    const groups = new Map<string, { name: string; tickets: MyTicket[] }>();

    for (const ticket of this.all()) {
      const key = ticket.tenant?.slug ?? 'sem-organizador';
      const group = groups.get(key) ?? { name: ticket.tenant?.name ?? 'Organizador', tickets: [] };
      group.tickets.push(ticket);
      groups.set(key, group);
    }

    return [...groups.values()];
  });

  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';

    this.tickets.myTickets(this.tenantSlug).subscribe({
      next: (tickets) => {
        this.all.set(tickets);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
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
