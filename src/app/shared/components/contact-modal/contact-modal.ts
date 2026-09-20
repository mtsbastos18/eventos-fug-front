import { Component, EventEmitter, HostListener, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { ContactService } from '../../../core/services/contact';

@Component({
  selector: 'app-contact-modal',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './contact-modal.html',
})
export class ContactModalComponent implements OnChanges {
  private contactService = inject(ContactService);
  private fb = inject(FormBuilder);
  private toastr = inject(ToastrService);

  @Input() show = false;
  @Output() closed = new EventEmitter<void>();

  isSubmitting = false;

  form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(180)]],
    phone: ['', Validators.maxLength(30)],
    company: ['', Validators.maxLength(120)],
    message: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(5000)]],
    website: [''],
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['show'] && this.show) {
      this.form.reset();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.show) this.close();
  }

  isInvalid(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || control.dirty);
  }

  close(): void {
    this.closed.emit();
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.contactService.send(this.form.getRawValue()).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.toastr.success('Recebemos sua mensagem e retornaremos em breve.', 'Mensagem enviada');
        this.close();
      },
      error: (err) => {
        this.isSubmitting = false;
        const message =
          err.status === 429
            ? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
            : err.error?.message || 'Não foi possível enviar sua mensagem.';
        this.toastr.error(message, 'Erro');
      },
    });
  }
}
