import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgxMaskDirective } from 'ngx-mask';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { WalkInService } from '../../../core/services/walk-in';
import { PublicWalkInInfo } from '../../../shared/models/walk-in';

type ViewState = 'loading' | 'ready' | 'done' | 'used' | 'expired' | 'not-found';

/**
 * Autocadastro na portaria: aberta pelo QR/link de uso único que o operador
 * gerou. Sem login — o token do link é a credencial.
 */
@Component({
  selector: 'app-walk-in-registration',
  imports: [CommonModule, ReactiveFormsModule, NgxMaskDirective, NavbarComponent],
  templateUrl: './walk-in-registration.html',
})
export class WalkInRegistrationComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private walkInService = inject(WalkInService);
  private fb = inject(FormBuilder);

  token = '';
  state: ViewState = 'loading';
  info: PublicWalkInInfo | null = null;
  isSubmitting = false;
  errorMessage = '';
  registeredName = '';

  form: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    email: ['', [Validators.required, Validators.email]],
    document: ['', [Validators.required, Validators.pattern(/^\d{11}$/)]],
    phone: [''],
    company: [''],
    position: [''],
    city: [''],
  });

  ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token');
    if (!token) {
      this.state = 'not-found';
      return;
    }

    this.token = token;
    this.walkInService.getPublicInvite(token).subscribe({
      next: (info) => {
        this.info = info;
        this.state = info.status === 'valid' ? 'ready' : info.status;
      },
      error: () => (this.state = 'not-found'),
    });
  }

  onSubmit(): void {
    if (this.form.invalid || this.isSubmitting) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting = true;
    this.errorMessage = '';

    this.walkInService.completeRegistration(this.token, this.form.value).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.registeredName = this.form.value.name;
        this.state = 'done';
      },
      error: (err) => {
        this.isSubmitting = false;

        if (err.status === 410) {
          this.state = err.error?.status === 'used' ? 'used' : 'expired';
        } else if (err.status === 404) {
          this.state = 'not-found';
        } else if (err.status === 429) {
          this.errorMessage = 'Muitas tentativas. Aguarde um instante e tente novamente.';
        } else {
          this.errorMessage = err.error?.message || 'Não foi possível concluir o cadastro. Tente novamente.';
        }
      },
    });
  }

  invalid(field: string): boolean {
    const control = this.form.get(field);
    return !!control && control.invalid && control.touched;
  }
}
