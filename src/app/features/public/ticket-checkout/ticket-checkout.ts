import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NgxMaskDirective, provideNgxMask } from 'ngx-mask';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { TicketCartService } from '../../../core/services/ticket-cart';
import { TicketService } from '../../../core/services/ticket';
import { OrderItemInput } from '../../../shared/models/ticket';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';

/**
 * Dados de cada participante antes do pagamento (SDD-venda-ingressos §5.1, D4).
 *
 * O ingresso é nominal: quem compra informa nome, CPF e e-mail de cada pessoa
 * que vai entrar. Em compra corporativa, quem paga não é quem entra.
 */
@Component({
  selector: 'app-ticket-checkout',
  imports: [CommonModule, ReactiveFormsModule, NavbarComponent, NgxMaskDirective],
  providers: [provideNgxMask()],
  templateUrl: './ticket-checkout.html',
})
export class TicketCheckoutComponent implements OnInit {
  private fb = inject(FormBuilder);
  private cartService = inject(TicketCartService);
  private tickets = inject(TicketService);
  private customerAuth = inject(CustomerAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  tenantSlug = '';
  isSubmitting = signal(false);
  cart = this.cartService.cart;
  total = this.cartService.total;

  /** Um grupo de campos por ingresso, na ordem das linhas do carrinho. */
  form: FormGroup = this.fb.group({ holders: this.fb.array([]) });

  get holders(): FormArray {
    return this.form.get('holders') as FormArray;
  }

  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';
    const cart = this.cart();

    if (!cart || cart.lines.length === 0) {
      this.toastr.info('Escolha seus ingressos para continuar.');
      this.router.navigate(['/e', this.tenantSlug]);
      return;
    }

    const customer = this.customerAuth.currentCustomer();

    cart.lines.forEach((line) => {
      for (let i = 0; i < line.quantity; i++) {
        // O primeiro ingresso já vem com os dados de quem está comprando:
        // na esmagadora maioria dos pedidos, ele é para a própria pessoa.
        const isFirst = this.holders.length === 0;

        this.holders.push(
          this.fb.group({
            batchId: [line.batchId],
            typeName: [line.typeName],
            batchName: [line.batchName],
            unitPrice: [line.unitPrice],
            name: [
              isFirst ? (customer?.name ?? '') : '',
              [Validators.required, Validators.maxLength(255)],
            ],
            email: [
              isFirst ? (customer?.email ?? '') : '',
              [Validators.required, Validators.email],
            ],
            document: [isFirst ? applyMask(customer?.document, '###.###.###-##') : '', [Validators.required]],
            phone: [isFirst ? applyMask(customer?.phone, '(##) #####-####') : '', [Validators.required]],
            // Empresa, cargo e cidade vão para a etiqueta de credenciamento e
            // para a exportação do organizador — mesma exigência que o
            // formulário de inscrição anterior fazia.
            company: ['', [Validators.required, Validators.maxLength(255)]],
            position: ['', [Validators.required, Validators.maxLength(255)]],
            city: ['', [Validators.required, Validators.maxLength(255)]],
            additional_info: ['', [Validators.maxLength(300)]],
          }),
        );
      }
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toastr.error('Preencha os dados de todos os ingressos.');
      return;
    }

    const cart = this.cart();
    if (!cart) return;

    // Agrupa por lote: é o formato que o backend espera, e é ele que faz a
    // reserva com lock por lote.
    const byBatch = new Map<number, OrderItemInput>();

    for (const group of this.holders.controls) {
      const value = group.value;
      const item: OrderItemInput = byBatch.get(value.batchId) ?? {
        ticket_batch_id: value.batchId,
        holders: [],
      };

      item.holders.push({
        name: value.name,
        email: value.email,
        document: value.document,
        phone: value.phone,
        company: value.company,
        position: value.position,
        city: value.city,
        additional_info: value.additional_info || null,
      });

      byBatch.set(value.batchId, item);
    }

    this.isSubmitting.set(true);

    this.tickets.createOrder(this.tenantSlug, cart.eventId, [...byBatch.values()], cart.accessCode).subscribe({
      next: (order) => {
        this.cartService.clear();

        // Pedido pago vai direto para o Mercado Pago; gratuito já nasce
        // confirmado e cai na tela do pedido, com o ingresso pronto.
        if (order.checkout_url) {
          window.location.href = order.checkout_url;
          return;
        }

        this.isSubmitting.set(false);
        this.router.navigate(['/e', this.tenantSlug, 'pedido', order.code]);
      },
      error: (err) => {
        this.isSubmitting.set(false);

        // Sessão recusada: o interceptor já leva para a tela de entrar com uma
        // mensagem própria. Repetir aqui mostraria o "Unauthenticated." cru.
        if (err?.status === 401) {
          return;
        }

        // O servidor devolve mensagens específicas e úteis — lote esgotado,
        // CPF já inscrito, limite por pedido. Vale mais que um texto genérico.
        const message =
          err?.error?.errors?.items?.[0] ??
          err?.error?.errors?.access_code?.[0] ??
          err?.error?.message ??
          'Não foi possível concluir o pedido.';

        this.toastr.error(message);
      },
    });
  }

  back(): void {
    // Volta com o link de acesso, senão o ingresso restrito some da vitrine.
    const accessCode = this.cart()?.accessCode;
    this.router.navigate(['/e', this.tenantSlug, 'inscricao', this.cart()?.eventId], {
      queryParams: accessCode ? { acesso: accessCode } : {},
    });
  }
}

/**
 * Formata o valor pré-preenchido no mesmo formato da máscara do campo.
 *
 * Os inputs usam `[dropSpecialCharacters]="false"`, então o validador do
 * ngx-mask espera o valor COM pontuação. O backend devolve só dígitos: o campo
 * exibia o CPF formatado, mas o controle guardava `86190806015` e acusava
 * erro de máscara até a pessoa apagar e redigitar um caractere.
 */
export function applyMask(value: string | null | undefined, pattern: string): string {
  const digits = (value ?? '').replace(/\D/g, '');
  if (digits.length !== pattern.split('#').length - 1) return value ?? '';

  let i = 0;
  return pattern.replace(/#/g, () => digits[i++]);
}
