import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { QuillModule } from 'ngx-quill';
import { NgxMaskDirective, NgxMaskPipe } from 'ngx-mask';
import { Subject, Subscription, interval, switchMap, takeWhile } from 'rxjs';
import { debounceTime, distinctUntilChanged, tap } from 'rxjs/operators';
import { EventService } from '../../../core/services/event';
import { TenantService } from '../../../core/services/tenant';
import { Participant } from '../../../shared/models/participant';
import { EventModel } from '../../../shared/models/event';
import { EventFormModalComponent } from '../event-form-modal/event-form-modal';
import { ParticipantImportModalComponent } from '../participant-import-modal/participant-import-modal';
import { QrCodeComponent } from '../../../shared/components/qr-code/qr-code';
import { WalkInService } from '../../../core/services/walk-in';
import { downloadTotemLauncher } from '../totem/totem-launcher';
import { WalkInInvite } from '../../../shared/models/walk-in';
import {
  LABEL_PRINT_CONFIG_STORAGE_KEY,
  LABEL_PRINT_JOB_STORAGE_KEY,
  LabelConfig,
  LabelPrintJob,
  loadLabelPrintConfig,
} from '../../../shared/models/label-print';

@Component({
  selector: 'app-participant-list',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    RouterLink,
    NgxMaskPipe,
    NgxMaskDirective,
    QuillModule,
    EventFormModalComponent,
    ParticipantImportModalComponent,
    QrCodeComponent,
  ],
  templateUrl: './participant-list.html',
  styleUrl: './participant-list.css',
})
export class ParticipantListComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private eventService = inject(EventService);
  private toastr = inject(ToastrService);
  private fb = inject(FormBuilder);
  private walkInService = inject(WalkInService);
  tenantService = inject(TenantService);

  eventId!: number;
  event: EventModel | null = null;
  participants: Participant[] = [];
  totalParticipants = 0;
  isLoading = true;
  error = '';
  deletingParticipantId: number | null = null;

  showConfirmEntryModal = false;
  participantToConfirm: Participant | null = null;
  /** O modal de confirmação de entrada também serve ao cadastro na portaria. */
  isWalkIn = false;
  /** Na portaria: o operador digita os dados, ou gera um QR para a pessoa digitar. */
  walkInMode: 'operator' | 'qr' = 'operator';
  invite: WalkInInvite | null = null;
  /** No cadastro pelo operador: começa desmarcado (só inscreve, sem check-in). */
  walkInCheckIn = false;
  isCreatingInvite = false;
  private invitePolling?: Subscription;
  isConfirmingEntry = false;
  labelConfig: LabelConfig = loadLabelPrintConfig();

  showEditEventModal = false;

  showPostEventForm = false;
  isSubmittingPostEvent = false;
  selectedVideo: File | null = null;
  selectedImages: File[] = [];

  postEventForm: FormGroup = this.fb.group({
    description: ['', Validators.required],
    flickrUrl: ['', [Validators.pattern('https?://(www.)?flickr.com/.*')]],
    youtube_video_url: ['', [Validators.pattern('https?://(www.)?youtube.com/.*')]],
  });

  filterForm: FormGroup = this.fb.group({
    search: [''],
    filterType: ['all'],
  });

  confirmEntryForm: FormGroup = this.fb.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', Validators.required],
    document: ['', Validators.required],
    company: [''],
    position: [''],
    city: [''],
    additional_info: ['', Validators.maxLength(300)],
  });

  currentPage = 1;
  lastPage = 1;

  private reload$ = new Subject<void>();

  get cpfMask(): string | null {
    return this.filterForm.get('filterType')?.value === 'cpf' ? '000.000.000-00' : null;
  }

  get visiblePages(): number[] {
    const maxButtons = 7;
    if (this.lastPage <= maxButtons) {
      return Array.from({ length: this.lastPage }, (_, i) => i + 1);
    }
    let start = Math.max(1, this.currentPage - 3);
    const end = Math.min(this.lastPage, start + maxButtons - 1);
    start = Math.max(1, end - maxButtons + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) {
      return;
    }
    this.eventId = +idParam;

    this.loadEvent();

    this.filterForm
      .get('filterType')!
      .valueChanges.subscribe(() => this.filterForm.get('search')!.setValue(''));

    this.filterForm.valueChanges
      .pipe(
        debounceTime(500),
        distinctUntilChanged((prev, curr) => JSON.stringify(prev) === JSON.stringify(curr)),
        tap(() => (this.currentPage = 1)),
      )
      .subscribe(() => this.reload$.next());

    this.reload$
      .pipe(
        tap(() => (this.isLoading = true)),
        switchMap(() => {
          const { search, filterType } = this.filterForm.value;
          return this.eventService.getEventParticipants(this.eventId, {
            page: this.currentPage,
            search: search?.trim() || undefined,
            filterType: filterType === 'all' ? undefined : filterType,
          });
        }),
      )
      .subscribe({
        next: (response) => {
          this.participants = response.data;
          this.totalParticipants = response.total;
          this.currentPage = response.current_page;
          this.lastPage = response.last_page;
          this.isLoading = false;
        },
        error: () => {
          this.error = 'Erro ao carregar lista de inscritos.';
          this.toastr.error('Não foi possível carregar a lista de inscritos.', 'Erro');
          this.isLoading = false;
        },
      });

    this.reload$.next();
  }

  deleteParticipant(participantId: number): void {
    if (confirm('Tem certeza que deseja remover este participante?')) {
      this.deletingParticipantId = participantId;
      this.eventService.deleteParticipant(this.eventId, participantId).subscribe({
        next: () => {
          this.toastr.success('Participante removido com sucesso!', 'Sucesso');
          this.deletingParticipantId = null;
          if (this.participants.length === 1 && this.currentPage > 1) {
            this.currentPage--;
          }
          this.reload$.next();
        },
        error: () => {
          this.toastr.error('Erro ao remover o participante.', 'Erro');
          this.deletingParticipantId = null;
        },
      });
    }
  }

  openConfirmEntryModal(participant: Participant): void {
    this.isWalkIn = false;
    this.confirmEntryForm.get('phone')!.setValidators(Validators.required);
    this.confirmEntryForm.get('phone')!.updateValueAndValidity();
    this.participantToConfirm = participant;
    this.confirmEntryForm.reset({
      name: participant.name,
      email: participant.email,
      phone: participant.phone,
      document: participant.document,
      company: participant.company ?? '',
      position: participant.position ?? '',
      city: participant.city ?? '',
      additional_info: participant.additional_info ?? '',
    });
    this.labelConfig = loadLabelPrintConfig();
    this.showConfirmEntryModal = true;
  }

  /** Baixa o .bat que abre o totem deste evento com impressão direta (sem janela do Windows). */
  downloadTotemLauncher(): void {
    downloadTotemLauncher(this.eventId, this.event?.title ?? '');
    this.toastr.info(
      'Copie o arquivo para o totem (Windows) e abra com dois cliques. A impressora da etiqueta precisa ser a padrão do Windows.',
      'Atalho do totem baixado',
      { timeOut: 9000 },
    );
  }

  openWalkInModal(): void {
    this.isWalkIn = true;
    this.walkInMode = 'operator';
    this.walkInCheckIn = false;
    this.stopInvitePolling();
    this.invite = null;
    this.participantToConfirm = null;
    // Na portaria o telefone é opcional: a fila não pode parar por ele.
    this.confirmEntryForm.get('phone')!.clearValidators();
    this.confirmEntryForm.reset({
      name: '',
      email: '',
      phone: '',
      document: '',
      company: '',
      position: '',
      city: '',
      additional_info: '',
    });
    this.labelConfig = loadLabelPrintConfig();
    this.showConfirmEntryModal = true;
  }

  selectWalkInMode(mode: 'operator' | 'qr'): void {
    this.walkInMode = mode;
    if (mode === 'qr' && !this.invite) {
      this.generateInvite();
    }
  }

  generateInvite(): void {
    this.stopInvitePolling();
    this.invite = null;
    this.isCreatingInvite = true;
    this.walkInService.createInvite(this.eventId).subscribe({
      next: (invite) => {
        this.invite = invite;
        this.isCreatingInvite = false;
        this.watchInvite(invite.id);
      },
      error: (err) => {
        this.isCreatingInvite = false;
        this.toastr.error(err?.error?.message || 'Não foi possível gerar o QR code.', 'Erro');
      },
    });
  }

  /**
   * Acompanha o convite até a pessoa concluir (ou o link expirar), para o
   * operador ver na hora que o cadastro entrou e imprimir a etiqueta.
   */
  private watchInvite(inviteId: number): void {
    this.invitePolling = interval(3000)
      .pipe(
        switchMap(() => this.walkInService.getInvite(this.eventId, inviteId)),
        takeWhile((invite) => invite.status === 'valid', true),
      )
      .subscribe({
        next: (invite) => {
          this.invite = invite;
          if (invite.status === 'used') {
            this.toastr.success(`${invite.participant?.name ?? 'Participante'} concluiu o cadastro.`, 'Portaria');
            this.reload$.next();
            this.loadEvent();
          }
        },
      });
  }

  private stopInvitePolling(): void {
    this.invitePolling?.unsubscribe();
    this.invitePolling = undefined;
  }

  get inviteUrl(): string | null {
    const tenantSlug = this.tenantService.currentTenant()?.slug;
    if (!this.invite || !tenantSlug) return null;
    return `${window.location.origin}/e/${tenantSlug}/portaria/${this.invite.token}`;
  }

  copyInviteUrl(): void {
    const url = this.inviteUrl;
    if (!url) return;
    navigator.clipboard.writeText(url).then(
      () => this.toastr.success('Link copiado.', 'Sucesso'),
      () => this.toastr.error('Não foi possível copiar o link.', 'Erro'),
    );
  }

  printInviteParticipantLabel(): void {
    const participant = this.invite?.participant;
    if (!participant || !this.event) return;

    const job: LabelPrintJob = {
      eventId: this.eventId,
      eventTitle: this.event.title,
      participants: [participant],
      config: this.labelConfig,
    };
    sessionStorage.setItem(LABEL_PRINT_JOB_STORAGE_KEY, JSON.stringify(job));
    window.open(`/admin/events/${this.eventId}/labels/print`, '_blank');
  }

  ngOnDestroy(): void {
    this.stopInvitePolling();
  }

  isWalkInParticipant(participant: Participant): boolean {
    return !participant.ticket_id && !!participant.registered_by_user_id;
  }

  saveLabelConfig(): void {
    localStorage.setItem(LABEL_PRINT_CONFIG_STORAGE_KEY, JSON.stringify(this.labelConfig));
  }

  closeConfirmEntryModal(): void {
    this.showConfirmEntryModal = false;
    this.participantToConfirm = null;
    this.isWalkIn = false;
    this.stopInvitePolling();
    this.invite = null;
  }

  submitConfirmEntry(): void {
    if (this.confirmEntryForm.invalid || (!this.isWalkIn && !this.participantToConfirm?.id)) {
      return;
    }

    const request$ = this.isWalkIn
      ? this.eventService.registerWalkIn(this.eventId, this.confirmEntryForm.value, this.walkInCheckIn)
      : this.eventService.confirmParticipantEntry(
          this.eventId,
          this.participantToConfirm!.id!,
          this.confirmEntryForm.value,
        );

    this.isConfirmingEntry = true;
    request$.subscribe({
      next: (res) => {
        this.toastr.success(res?.message || 'Entrada confirmada!', 'Sucesso');
        this.isConfirmingEntry = false;
        this.closeConfirmEntryModal();
        this.reload$.next();
        this.loadEvent();
      },
      error: (err) => {
        const fallback = this.isWalkIn ? 'Erro ao cadastrar participante.' : 'Erro ao confirmar entrada.';
        this.toastr.error(err?.error?.message || fallback, 'Erro');
        this.isConfirmingEntry = false;
      },
    });
  }

  printParticipantLabel(): void {
    if (!this.event) return;

    const formValue = this.confirmEntryForm.value;
    // No cadastro na portaria ainda não há participante salvo: a etiqueta sai
    // dos dados digitados, o que permite imprimir enquanto a pessoa espera.
    const base: Participant = this.participantToConfirm ?? {
      event_id: this.eventId,
      name: formValue.name,
      email: formValue.email,
      document: formValue.document,
      phone: formValue.phone,
    };
    const job: LabelPrintJob = {
      eventId: this.eventId,
      eventTitle: this.event.title,
      participants: [
        {
          ...base,
          name: formValue.name || base.name,
          company: formValue.company,
          position: formValue.position,
          city: formValue.city,
        },
      ],
      config: this.labelConfig,
    };
    sessionStorage.setItem(LABEL_PRINT_JOB_STORAGE_KEY, JSON.stringify(job));
    window.open(`/admin/events/${this.eventId}/labels/print`, '_blank');
  }

  showImportModal = false;

  onParticipantsImported(count: number): void {
    if (count > 0) {
      this.reload$.next();
      this.loadEvent();
    }
  }

  exportParticipants(): void {
    if (!this.eventId) return;
    this.eventService.exportEventParticipants(this.eventId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `inscritos-${this.event?.slug}.xlsx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      },
      error: () => {
        this.toastr.error('Erro ao exportar participantes.', 'Erro');
      },
    });
  }

  private loadEvent(): void {
    this.eventService.getEventById(this.eventId).subscribe({
      next: (eventData) => {
        this.event = eventData;
      },
      error: () => {
        this.error = 'Erro ao carregar detalhes do evento.';
        this.toastr.error('Não foi possível carregar os detalhes do evento.', 'Erro');
      },
    });
  }

  goToPage(page: number) {
    if (page < 1 || page > this.lastPage) return;
    this.currentPage = page;
    this.reload$.next();
  }

  openEditEventModal(): void {
    this.showEditEventModal = true;
  }

  closeEditEventModal(): void {
    this.showEditEventModal = false;
  }

  onEventSaved(): void {
    this.showEditEventModal = false;
    this.loadEvent();
  }

  get publicEventUrl(): string | null {
    const tenantSlug = this.tenantService.currentTenant()?.slug;
    if (!this.event || !tenantSlug) return null;
    return `${window.location.origin}/e/${tenantSlug}/inscricao/${this.event.slug ?? this.event.id}`;
  }

  copyPublicEventUrl(): void {
    const url = this.publicEventUrl;
    if (!url) return;
    navigator.clipboard.writeText(url).then(
      () => this.toastr.success('Link do evento copiado.', 'Sucesso'),
      () => this.toastr.error('Não foi possível copiar o link.', 'Erro'),
    );
  }

  deleteEventAndExit(): void {
    if (!this.event) return;
    if (!confirm('Tem certeza que deseja excluir este evento? Essa ação não pode ser desfeita.')) {
      return;
    }
    this.eventService.deleteEvent(this.eventId).subscribe({
      next: () => {
        this.toastr.success('Evento excluído com sucesso!', 'Sucesso');
        this.router.navigate(['/admin/events']);
      },
      error: () => this.toastr.error('Erro ao excluir evento.', 'Erro'),
    });
  }

  openPostEventForm(): void {
    if (!this.event) return;
    this.postEventForm.reset();

    this.eventService.getPostEventDetails(this.eventId.toString()).subscribe({
      next: (response) => {
        this.postEventForm.patchValue({
          description: response.description || '',
          flickrUrl: '',
          youtube_video_url: response.youtube_video_url || '',
        });
        this.selectedVideo = null;
        this.selectedImages = [];
        this.showPostEventForm = true;
      },
      error: () => {
        this.selectedVideo = null;
        this.selectedImages = [];
        this.showPostEventForm = true;
      },
    });
  }

  closePostEventForm(): void {
    this.showPostEventForm = false;
    this.selectedVideo = null;
    this.selectedImages = [];
    this.postEventForm.reset();
  }

  onVideoSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      this.selectedVideo = file;
    }
  }

  onImagesSelected(event: Event): void {
    const files = (event.target as HTMLInputElement).files;
    if (files) {
      this.selectedImages = Array.from(files);
    }
  }

  onSubmitPostEvent(): void {
    if (this.postEventForm.invalid || !this.eventId) return;

    this.isSubmittingPostEvent = true;
    const formData = new FormData();

    formData.append('description', this.postEventForm.get('description')?.value);
    formData.append('flickrUrl', this.postEventForm.get('flickrUrl')?.value);
    if (this.postEventForm.get('youtube_video_url')?.value) {
      formData.append('youtube_video_url', this.postEventForm.get('youtube_video_url')?.value);
    }
    if (this.selectedVideo) {
      formData.append('video', this.selectedVideo);
    }
    this.selectedImages.forEach((image) => {
      formData.append('images[]', image);
    });

    this.eventService.savePostEventDetail(this.eventId, formData).subscribe({
      next: () => {
        this.isSubmittingPostEvent = false;
        this.toastr.success('Detalhes pós-evento salvos com sucesso!', 'Sucesso');
        this.closePostEventForm();
      },
      error: () => {
        this.isSubmittingPostEvent = false;
        this.toastr.error('Erro ao salvar os detalhes do evento.', 'Erro');
      },
    });
  }
}
