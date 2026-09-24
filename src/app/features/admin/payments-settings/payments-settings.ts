import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { MercadoPagoStatus, SalesAdminService } from '../../../core/services/sales-admin';

/**
 * Conexão da conta do Mercado Pago do cliente (SDD-venda-ingressos §8.2, E12).
 *
 * É a tela que liga o dinheiro: sem ela conectada, o cliente só opera eventos
 * gratuitos (D19). O pagamento cai direto na conta dele; a plataforma retém
 * apenas a comissão, na própria transação.
 */
@Component({
  selector: 'app-payments-settings',
  imports: [CommonModule],
  templateUrl: './payments-settings.html',
})
export class PaymentsSettingsComponent implements OnInit {
  private sales = inject(SalesAdminService);
  private route = inject(ActivatedRoute);
  private toastr = inject(ToastrService);

  status = signal<MercadoPagoStatus | null>(null);
  isLoading = signal(true);
  isConnecting = signal(false);

  ngOnInit(): void {
    // O callback do OAuth devolve o navegador para cá com `?mp=`.
    const outcome = this.route.snapshot.queryParamMap.get('mp');

    if (outcome === 'conectado') {
      this.toastr.success('Conta do Mercado Pago conectada.');
    } else if (outcome === 'cancelado') {
      this.toastr.info('Autorização cancelada.');
    } else if (outcome === 'erro') {
      this.toastr.error('Não foi possível concluir a conexão. Tente novamente.');
    }

    this.load();
  }

  private load(): void {
    this.sales.mercadoPagoStatus().subscribe({
      next: (status) => {
        this.status.set(status);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  connect(): void {
    this.isConnecting.set(true);

    this.sales.mercadoPagoConnect().subscribe({
      next: (res) => {
        // Sai do nosso domínio: quem autentica é o Mercado Pago, com a conta
        // do próprio cliente. Nenhuma credencial passa por aqui.
        window.location.href = res.authorization_url;
      },
      error: (err) => {
        this.isConnecting.set(false);
        this.toastr.error(err?.error?.message ?? 'Não foi possível iniciar a conexão.');
      },
    });
  }

  disconnect(): void {
    const pending = this.status()?.pending_orders ?? 0;

    const warning = pending > 0
      ? `\n\nHá ${pending} pedido(s) aguardando pagamento. Eles continuam válidos e o dinheiro ainda cai na sua conta — o que para é a venda nova.`
      : '';

    if (!confirm(`Desconectar a conta do Mercado Pago?${warning}`)) return;

    this.sales.mercadoPagoDisconnect().subscribe({
      next: (res) => {
        this.toastr.success(res.message);
        this.load();
      },
      error: () => this.toastr.error('Não foi possível desconectar.'),
    });
  }
}
