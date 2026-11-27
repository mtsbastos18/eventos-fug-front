import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { AdminOrder, SalesAdminService } from '../../../core/services/sales-admin';
import { TicketAdminService, TicketBatchAdmin } from '../../../core/services/ticket-admin';

/** Vendas do evento: acompanhamento, estorno e cortesia (SDD-venda-ingressos §8.2). */
@Component({
  selector: 'app-sales-management',
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
  templateUrl: './sales-management.html',
})
export class SalesManagementComponent implements OnInit {
  private fb = inject(FormBuilder);
  private sales = inject(SalesAdminService);
  private tickets = inject(TicketAdminService);
  private route = inject(ActivatedRoute);
  private toastr = inject(ToastrService);

  eventId = 0;
  orders = signal<AdminOrder[]>([]);
  isLoading = signal(true);
  search = '';
  status = '';
  page = signal(1);
  lastPage = signal(1);
  total = signal(0);

  batches = signal<Array<TicketBatchAdmin & { label: string }>>([]);
  showCourtesy = signal(false);

  courtesyForm: FormGroup = this.fb.group({
    ticket_batch_id: [null, Validators.required],
    holders: this.fb.array([]),
  });

  get holders(): FormArray {
    return this.courtesyForm.get('holders') as FormArray;
  }

  ngOnInit(): void {
    this.eventId = Number(this.route.snapshot.paramMap.get('id'));
    this.load();
    this.loadBatches();
    this.addHolder();
  }

  load(): void {
    this.isLoading.set(true);

    this.sales.listOrders(this.eventId, {
      search: this.search || undefined,
      status: this.status || undefined,
      page: this.page(),
    }).subscribe({
      next: (res) => {
        this.orders.set(res.data);
        this.lastPage.set(res.last_page);
        this.total.set(res.total);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  private loadBatches(): void {
    this.tickets.listTypes(this.eventId).subscribe({
      next: (types) => {
        this.batches.set(
          types.flatMap((type) =>
            type.batches.map((batch) => ({ ...batch, label: `${type.name} — ${batch.name}` })),
          ),
        );
      },
    });
  }

  applyFilters(): void {
    this.page.set(1);
    this.load();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.lastPage()) return;
    this.page.set(page);
    this.load();
  }

  /**
   * O servidor recusa o estorno de pedido com participante já credenciado e
   * devolve 422 explicando (caso de borda C10). A confirmação acontece então
   * com a mensagem dele em mãos — e não com um "tem certeza?" genérico antes,
   * que não diz o que está em jogo.
   */
  refund(order: AdminOrder, force = false): void {
    if (!force && !confirm(`Estornar o pedido ${order.code}? O valor volta para o comprador.`)) {
      return;
    }

    this.sales.refund(order.id, force).subscribe({
      next: (res) => {
        this.toastr.success(res.message);
        this.load();
      },
      error: (err) => {
        const message = err?.error?.errors?.order?.[0] ?? err?.error?.message ?? 'Não foi possível estornar.';

        if (err?.status === 422 && err?.error?.errors?.order && confirm(`${message}\n\nEstornar mesmo assim?`)) {
          this.refund(order, true);
          return;
        }

        this.toastr.error(message);
      },
    });
  }

  addHolder(): void {
    this.holders.push(
      this.fb.group({
        name: ['', Validators.required],
        email: ['', [Validators.required, Validators.email]],
        document: ['', Validators.required],
        // Opcionais na cortesia, ao contrário da compra: quando preenchidos,
        // alimentam a etiqueta de credenciamento.
        company: [''],
        position: [''],
        city: [''],
      }),
    );
  }

  removeHolder(index: number): void {
    if (this.holders.length > 1) {
      this.holders.removeAt(index);
    }
  }

  submitCourtesy(): void {
    if (this.courtesyForm.invalid) {
      this.courtesyForm.markAllAsTouched();
      return;
    }

    this.sales.courtesy(this.eventId, this.courtesyForm.value).subscribe({
      next: (res) => {
        this.toastr.success(res.message);
        this.showCourtesy.set(false);
        this.courtesyForm.reset();
        this.holders.clear();
        this.addHolder();
        this.load();
        this.loadBatches();
      },
      error: (err) => {
        const errors = err?.error?.errors;
        const first = errors ? Object.values(errors)[0] : null;
        this.toastr.error(
          Array.isArray(first) ? String(first[0]) : (err?.error?.message ?? 'Não foi possível emitir a cortesia.'),
        );
      },
    });
  }

  exportOrders(): void {
    this.sales.exportOrders(this.eventId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `vendas-evento-${this.eventId}.xlsx`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.toastr.error('Não foi possível exportar.'),
    });
  }

  /** Mesmos rótulos de `OrderStatus::label()` no backend. */
  statusLabel(status: string): string {
    return {
      pending: 'Aguardando pagamento',
      paid: 'Pago',
      paid_pending_review: 'Pago — requer atenção',
      expired: 'Expirado',
      cancelled: 'Cancelado',
      refunded: 'Estornado',
      failed: 'Não aprovado',
      charged_back: 'Chargeback',
    }[status] ?? status;
  }

  statusBadgeClass(status: string): string {
    return {
      paid: 'badge badge-success badge-dot',
      paid_pending_review: 'badge badge-warning badge-dot',
      pending: 'badge badge-warning badge-dot',
      refunded: 'badge badge-danger badge-dot',
      charged_back: 'badge badge-danger badge-dot',
      expired: 'badge badge-neutral badge-dot',
      cancelled: 'badge badge-neutral badge-dot',
      failed: 'badge badge-neutral badge-dot',
    }[status] ?? 'badge badge-neutral badge-dot';
  }

  canRefund(order: AdminOrder): boolean {
    return order.status === 'paid' || order.status === 'paid_pending_review';
  }
}
