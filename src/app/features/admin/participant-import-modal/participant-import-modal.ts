import { Component, EventEmitter, Input, Output, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ToastrService } from 'ngx-toastr';
import { EventService } from '../../../core/services/event';
import { ParticipantImportReport } from '../../../shared/models/participant-import';

type Step = 'file' | 'preview' | 'done';

/**
 * Importação em lote: baixa a planilha modelo, envia, vê a prévia e confirma.
 * O arquivo fica em memória entre a prévia e a confirmação — o servidor não
 * guarda nada e reanalisa na gravação.
 */
@Component({
  selector: 'app-participant-import-modal',
  imports: [CommonModule, FormsModule],
  templateUrl: './participant-import-modal.html',
})
export class ParticipantImportModalComponent {
  private eventService = inject(EventService);
  private toastr = inject(ToastrService);

  @Input({ required: true }) eventId!: number;
  @Output() closed = new EventEmitter<void>();
  @Output() imported = new EventEmitter<number>();

  step = signal<Step>('file');
  file = signal<File | null>(null);
  report = signal<ParticipantImportReport | null>(null);
  busy = signal(false);
  downloading = signal(false);
  fileError = signal<string | null>(null);
  sendEmail = false;

  problemRows = computed(() => (this.report()?.rows ?? []).filter((r) => r.status !== 'valid'));

  downloadTemplate(): void {
    this.downloading.set(true);
    this.eventService.downloadParticipantImportTemplate(this.eventId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'modelo-importacao-participantes.xlsx';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        this.downloading.set(false);
      },
      error: () => {
        this.downloading.set(false);
        this.toastr.error('Não foi possível baixar a planilha modelo.', 'Erro');
      },
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.fileError.set(null);

    if (file && file.size > 2 * 1024 * 1024) {
      this.fileError.set('A planilha deve ter no máximo 2 MB.');
      input.value = '';
      this.file.set(null);
      return;
    }
    this.file.set(file);
  }

  analyze(): void {
    const file = this.file();
    if (!file || this.busy()) return;

    this.busy.set(true);
    this.fileError.set(null);
    this.eventService.previewParticipantImport(this.eventId, file).subscribe({
      next: (report) => {
        this.report.set(report);
        this.step.set('preview');
        this.busy.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.fileError.set(this.errorMessage(err));
      },
    });
  }

  confirm(): void {
    const file = this.file();
    if (!file || this.busy() || !this.report()?.summary.valid) return;

    this.busy.set(true);
    this.eventService.importParticipants(this.eventId, file, this.sendEmail).subscribe({
      next: (report) => {
        this.report.set(report);
        this.step.set('done');
        this.busy.set(false);
        this.imported.emit(report.imported ?? 0);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(false);
        this.toastr.error(this.errorMessage(err), 'Erro ao importar');
      },
    });
  }

  backToFile(): void {
    this.step.set('file');
    this.report.set(null);
  }

  close(): void {
    if (this.busy()) return;
    this.closed.emit();
  }

  formatCpf(doc: string | null): string {
    if (!doc) return '—';
    return doc.length === 11 ? doc.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : doc;
  }

  private errorMessage(err: HttpErrorResponse): string {
    const errors = err.error?.errors;
    if (errors) {
      const first = Object.values(errors)[0];
      if (Array.isArray(first) && first.length) return String(first[0]);
    }
    return err.error?.message || 'Não foi possível processar a planilha.';
  }
}
