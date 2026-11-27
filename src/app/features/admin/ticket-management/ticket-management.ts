import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import {
  TicketAccessCodeAdmin,
  TicketAdminService,
  TicketBatchAdmin,
  TicketTypeAdmin,
} from '../../../core/services/ticket-admin';
import { SalesAdminService } from '../../../core/services/sales-admin';
import { TenantService } from '../../../core/services/tenant';
import { EventService } from '../../../core/services/event';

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
  private tenantService = inject(TenantService);
  private eventService = inject(EventService);

  eventId = 0;
  /** Slug do evento para o link de acesso; até carregar, o link usa o id (a página aceita os dois). */
  eventSlug = signal<string | null>(null);
  types = signal<TicketTypeAdmin[]>([]);
  isLoading = signal(true);
  mpConnected = signal(true);

  showTypeForm = signal(false);
  batchFormFor = signal<number | null>(null);
  /** Tipo cujo formulário de link está aberto, e o link em edição (nulo = novo). */
  codeFormFor = signal<number | null>(null);
  editingCode = signal<TicketAccessCodeAdmin | null>(null);

  typeForm: FormGroup = this.fb.group({
    name: ['', [Validators.required]],
    description: [''],
    min_per_order: [1, [Validators.required, Validators.min(1)]],
    max_per_order: [5, [Validators.required, Validators.min(1)]],
    restricted: [false],
  });

  codeForm: FormGroup = this.fb.group({
    label: ['', [Validators.required]],
    code: ['', [Validators.pattern(/^[A-Za-z0-9-]{6,32}$/)]],
    max_uses: [null as number | null, [Validators.min(1)]],
    expires_at: [''],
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

    this.eventService.getEventById(this.eventId).subscribe({
      next: (event) => this.eventSlug.set(event.slug ?? null),
    });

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

    const { restricted, ...value } = this.typeForm.value;
    const payload = { ...value, visibility: restricted ? 'restricted' : 'public' };

    this.tickets.createType(this.eventId, payload).subscribe({
      next: () => {
        this.toastr.success('Tipo de ingresso criado.');
        this.typeForm.reset({ min_per_order: 1, max_per_order: 5, restricted: false });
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

  /**
   * Restrito some da página do evento e só aparece por link de acesso
   * (SDD-codigos-acesso-ingresso). Voltar a público não apaga os links: eles
   * só deixam de ter efeito.
   */
  toggleVisibility(type: TicketTypeAdmin): void {
    const restricting = type.visibility !== 'restricted';
    const question = restricting
      ? `Tornar "${type.name}" restrito? Ele some da página do evento e só aparece para quem tiver um link de acesso.`
      : `Tornar "${type.name}" público? Ele volta a aparecer na página do evento para qualquer pessoa.`;

    if (!confirm(question)) return;

    this.tickets.updateType(type.id, { visibility: restricting ? 'restricted' : 'public' }).subscribe({
      next: () => {
        this.toastr.success(restricting ? 'Ingresso agora é restrito.' : 'Ingresso agora é público.');
        this.load();
      },
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível alterar o ingresso.')),
    });
  }

  hasActiveCode(type: TicketTypeAdmin): boolean {
    return (type.access_codes ?? []).some((code) => code.status === 'valid');
  }

  /** Link pronto para enviar ao patrocinador, com o slug do evento — é o endereço que o público vê. */
  accessUrl(code: TicketAccessCodeAdmin): string {
    const tenantSlug = this.tenantService.currentTenant()?.slug ?? '';
    return `${window.location.origin}/e/${tenantSlug}/inscricao/${this.eventSlug() ?? this.eventId}?acesso=${encodeURIComponent(code.code)}`;
  }

  copyAccessUrl(code: TicketAccessCodeAdmin): void {
    navigator.clipboard.writeText(this.accessUrl(code)).then(
      () => this.toastr.success(`Link de "${code.label}" copiado.`),
      () => this.toastr.error('Não foi possível copiar. Selecione o link e copie manualmente.'),
    );
  }

  openCodeForm(typeId: number, code: TicketAccessCodeAdmin | null = null): void {
    this.codeFormFor.set(typeId);
    this.editingCode.set(code);
    this.codeForm.reset({
      label: code?.label ?? '',
      code: code?.code ?? '',
      max_uses: code?.max_uses ?? null,
      expires_at: code?.expires_at ? code.expires_at.slice(0, 16) : '',
    });
  }

  closeCodeForm(): void {
    this.codeFormFor.set(null);
    this.editingCode.set(null);
  }

  saveCode(): void {
    const typeId = this.codeFormFor();
    if (!typeId || this.codeForm.invalid) {
      this.codeForm.markAllAsTouched();
      return;
    }

    const value = this.codeForm.value;
    const payload: Partial<TicketAccessCodeAdmin> = {
      label: value.label,
      max_uses: value.max_uses || null,
      expires_at: value.expires_at || null,
    };
    // Código em branco no novo link = o servidor gera.
    if (value.code) payload.code = value.code.toUpperCase();

    const editing = this.editingCode();
    const request = editing
      ? this.tickets.updateAccessCode(editing.id, payload)
      : this.tickets.createAccessCode(typeId, payload);

    request.subscribe({
      next: (saved) => {
        this.toastr.success(editing ? 'Link atualizado.' : `Link "${saved.label}" criado.`);
        this.closeCodeForm();
        this.load();
      },
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível salvar o link.')),
    });
  }

  toggleCode(code: TicketAccessCodeAdmin): void {
    this.tickets.updateAccessCode(code.id, { is_active: !code.is_active }).subscribe({
      next: () => this.load(),
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível alterar o link.')),
    });
  }

  deleteCode(code: TicketAccessCodeAdmin): void {
    if (!confirm(`Excluir o link "${code.label}"?`)) return;

    this.tickets.deleteAccessCode(code.id).subscribe({
      next: () => {
        this.toastr.success('Link removido.');
        this.load();
      },
      error: (err) => this.toastr.error(this.firstError(err, 'Não foi possível excluir o link.')),
    });
  }

  codeBadgeClass(status: string): string {
    return {
      valid: 'badge badge-success badge-dot',
      exhausted: 'badge badge-danger badge-dot',
      expired: 'badge badge-neutral badge-dot',
      inactive: 'badge badge-neutral badge-dot',
    }[status] ?? 'badge badge-neutral badge-dot';
  }

  codeStatusLabel(status: string): string {
    return { valid: 'Ativo', exhausted: 'Esgotado', expired: 'Expirado', inactive: 'Desativado' }[status] ?? status;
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
      a_venda: 'badge badge-success badge-dot',
      esgotado: 'badge badge-danger badge-dot',
      agendado: 'badge badge-info badge-dot',
      encerrado: 'badge badge-neutral badge-dot',
      inativo: 'badge badge-neutral badge-dot',
    }[status] ?? 'badge badge-neutral badge-dot';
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
