import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';

type Mode = 'forgot' | 'reset' | 'verify';

/**
 * Senha e confirmação de e-mail da conta do participante
 * (SDD-venda-ingressos §7.1).
 *
 * Três modos numa tela só porque os três chegam do mesmo lugar: um link de
 * e-mail com `?token=&email=`. Também responde fora do path do cliente, já que
 * os e-mails de conta são da PLATAFORMA (decisão D11) e não sabem de qual
 * organizador a pessoa veio.
 */
@Component({
  selector: 'app-customer-password',
  imports: [CommonModule, ReactiveFormsModule, NavbarComponent],
  templateUrl: './customer-password.html',
})
export class CustomerPasswordComponent implements OnInit {
  private fb = inject(FormBuilder);
  private auth = inject(CustomerAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  mode = signal<Mode>('forgot');
  isLoading = signal(false);
  done = signal(false);
  message = signal('');
  tenantSlug = '';

  forgotForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
  });

  resetForm: FormGroup = this.fb.group({
    password: ['', [Validators.required, Validators.minLength(8)]],
    password_confirmation: ['', [Validators.required]],
  });

  private token = '';
  private email = '';

  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';

    const path = this.route.snapshot.routeConfig?.path ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';

    if (path === 'verificar-email') {
      this.mode.set('verify');
      this.verify();
      return;
    }

    this.mode.set(path === 'redefinir-senha' ? 'reset' : 'forgot');
  }

  submitForgot(): void {
    if (this.forgotForm.invalid) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.auth.forgotPassword(this.forgotForm.value.email).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.done.set(true);
        // A resposta é genérica de propósito: não revela se o e-mail existe
        // (risco S9). A tela repete a mensagem do servidor tal como veio.
        this.message.set(res.message);
      },
      error: () => {
        this.isLoading.set(false);
        this.toastr.error('Não foi possível enviar o link agora.');
      },
    });
  }

  submitReset(): void {
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    const value = this.resetForm.value;

    if (value.password !== value.password_confirmation) {
      this.toastr.error('As senhas não coincidem.');
      return;
    }

    this.isLoading.set(true);
    this.auth
      .resetPassword({ token: this.token, email: this.email, ...value })
      .subscribe({
        next: () => {
          this.isLoading.set(false);
          this.toastr.success('Senha redefinida. Entre com a nova senha.');
          this.goToLogin();
        },
        error: (err) => {
          this.isLoading.set(false);
          this.toastr.error(err?.error?.message ?? 'Link inválido ou expirado.');
        },
      });
  }

  private verify(): void {
    this.isLoading.set(true);
    this.auth.verifyEmail(this.email, this.token).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.done.set(true);
        this.message.set(res.message);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.done.set(true);
        this.message.set(err?.error?.message ?? 'Link inválido ou expirado. Peça um novo.');
      },
    });
  }

  goToLogin(): void {
    this.router.navigate(this.tenantSlug ? ['/e', this.tenantSlug, 'entrar'] : ['/']);
  }
}
