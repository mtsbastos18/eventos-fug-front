import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import {
  TicketAdminService,
  TicketBatchAdmin,
  TicketTypeAdmin,
} from '../../../core/services/ticket-admin';
import { SalesAdminService } from '../../../core/services/sales-admin';

/**
 * Tipos de ingresso e lotes do evento (SDD-venda-ingressos §8.2).
 *
 * A tela avisa antes, e não depois: sem a conta do Mercado Pago conectada o
 * organizador só consegue criar ingresso gratuito (decisão D19), e é melhor
 * ele saber disso montando o catálogo do que na frente do primeiro comprador.
 */
@Component({
  selector: 'app-ticket-management',
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './ticket-management.html',
})
export class TicketManagementComponent implements OnInit {
  private fb = inject(FormBuilder);
  private tickets = inject(TicketAdminService);
  private sales = inject(SalesAdminService);
  private route = inject(ActivatedRoute);
  private toastr = inject(ToastrService);

  eventId = 0;
  types = signal<TicketTypeAdmin[]>([]);
  isLoading = signal(true);
  mpConnected = signal(true);

  showTypeForm = signal(false);
  batchFormFor = signal<number | null>(null);

  typeForm: FormGroup = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
    min_per_order: [1, [Validators.required, Validators.min(1)]],
    max_per_order: [5, [Validators.required, Validators.min(1)]],
  });

  batchForm: FormGroup = this.fb.group({
    name: ['', [Validators.required]],
    price: [0, [Validators.required, Validators.min(0)]],
    quantity: [50, [Validators.required, Validators.min(1)]],
    starts_at: [''],
    ends_at: [''],
  });

  ngOnInit(): void {
    this.eventId = Number(this.route.snapshot.paramMap.get('id'));
    this.load();

    this.sales.mercadoPagoStatus().subscribe({
      next: (status) => this.mpConnected.set(status.connected),
      error: () => this.mpConnected.set(false),
    });
  }

  private load(): void {
    this.tickets.listTypes(this.eventId).subscribe({
      next: (types) => {
        this.types.set(types);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  saveType(): void {
    if (this.typeForm.invalid) {
      this.typeForm.markAllAsTouched();
      return;
    }

    this.tickets.createType(this.eventId, this.typeForm.value).subscribe({
      next: () => {
        this.toastr.success('Tipo de ingresso criado.');
        this.typeForm.reset({ min_per_order: 1, max_per_order: 5 });
        this.showTypeForm.set(false);
        this.load();
      },
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível criar o tipo.')),
    });
  }

  deleteType(type: TicketTypeAdmin): void {
    if (!confirm(`Excluir o tipo "${type.name}"?`)) return;

    this.tickets.deleteType(type.id).subscribe({
      next: () => {
        this.toastr.success('Tipo removido.');
        this.load();
      },
      // O servidor recusa exclusão de tipo com venda e manda desativar —
      // a mensagem dele é mais útil que qualquer texto genérico daqui.
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível excluir.')),
    });
  }

  openBatchForm(typeId: number): void {
    this.batchFormFor.set(typeId);
    this.batchForm.reset({ name: '', price: 0, quantity: 50, starts_at: '', ends_at: '' });
  }

  saveBatch(): void {
    const typeId = this.batchFormFor();
    if (!typeId || this.batchForm.invalid) {
      this.batchForm.markAllAsTouched();
      return;
    }

    const value = { ...this.batchForm.value };
    // Campo de data vazio precisa virar ausência, não string vazia.
    if (!value.starts_at) delete value.starts_at;
    if (!value.ends_at) delete value.ends_at;

    this.tickets.createBatch(typeId, value).subscribe({
      next: () => {
        this.toastr.success('Lote criado.');
        this.batchFormFor.set(null);
        this.load();
      },
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível criar o lote.')),
    });
  }

  toggleBatch(batch: TicketBatchAdmin): void {
    this.tickets.toggleBatch(batch.id).subscribe({
      next: () => this.load(),
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível alterar o lote.')),
    });
  }

  deleteBatch(batch: TicketBatchAdmin): void {
    if (!confirm(`Excluir o lote "${batch.name}"?`)) return;

    this.tickets.deleteBatch(batch.id).subscribe({
      next: () => {
        this.toastr.success('Lote removido.');
        this.load();
      },
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível excluir o lote.')),
    });
  }

  batchBadgeClass(status: string): string {
    return {
      a_venda: 'bg-green-100 text-green-800',
      esgotado: 'bg-red-100 text-red-800',
      agendado: 'bg-blue-100 text-blue-800',
      encerrado: 'bg-gray-100 text-gray-600',
      inativo: 'bg-gray-100 text-gray-600',
    }[status] ?? 'bg-gray-100 text-gray-600';
  }

  /**
   * As mensagens de validação do servidor são específicas e úteis — quanto
   * ainda cabe no evento, quantos já foram vendidos, o que fazer em seguida.
   * Trocá-las por um texto genérico jogaria fora a parte que ajuda.
   */
  private firstError(err: any, fallback: string): string {
    const errors = err?.error?.errors;
    if (errors) {
      const first = Object.values(errors)[0];
      if (Array.isArray(first) && first.length) return String(first[0]);
    }
    return err?.error?.message ?? fallback;
  }
}
