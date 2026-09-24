import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NgxMaskDirective, provideNgxMask } from 'ngx-mask';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';

/**
 * Entrada e cadastro do participante (SDD-venda-ingressos §8.1).
 *
 * Uma tela só, com dois modos, porque é assim que a pessoa pensa: ela quer
 * comprar, e "entrar ou criar conta" é um detalhe do caminho. Separar em duas
 * páginas obrigaria a escolher antes de saber se já tem conta.
 */
@Component({
  selector: 'app-customer-auth',
  imports: [CommonModule, ReactiveFormsModule, RouterLink, NavbarComponent, NgxMaskDirective],
  providers: [provideNgxMask()],
  templateUrl: './customer-auth.html',
})
export class CustomerAuthComponent implements OnInit {
  private fb = inject(FormBuilder);
  private auth = inject(CustomerAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);

  tenantSlug = '';
  mode = signal<'login' | 'register'>('login');
  isLoading = signal(false);

  loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  registerForm: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    email: ['', [Validators.required, Validators.email]],
    document: ['', [Validators.required]],
    phone: [''],
    password: ['', [Validators.required, Validators.minLength(8)]],
    password_confirmation: ['', [Validators.required]],
  });

  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';

    if (this.route.snapshot.routeConfig?.path === 'criar-conta') {
      this.mode.set('register');
    }

    // Já logado e caiu aqui: manda para onde ele queria ir.
    if (this.auth.isAuthenticated()) {
      this.goAfterAuth();
    }
  }

  switchTo(mode: 'login' | 'register'): void {
    this.mode.set(mode);
  }

  submitLogin(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.auth.login(this.loginForm.value).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.goAfterAuth();
      },
      error: (err) => {
        this.isLoading.set(false);
        this.toastr.error(err?.error?.message ?? 'Não foi possível entrar.');
      },
    });
  }

  submitRegister(): void {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    const value = this.registerForm.value;

    if (value.password !== value.password_confirmation) {
      this.toastr.error('As senhas não coincidem.');
      return;
    }

    this.isLoading.set(true);
    // `tenant_slug` só serve para o e-mail de verificação citar onde a conta
    // nasceu (decisão D11) — a conta em si é da plataforma.
    this.auth.register({ ...value, tenant_slug: this.tenantSlug }).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.toastr.success('Conta criada. Confirme seu e-mail quando puder.');
        this.goAfterAuth();
      },
      error: (err) => {
        this.isLoading.set(false);
        const message = err?.error?.message ?? 'Não foi possível criar a conta.';

        // A resposta 409 diz explicitamente que a conta já existe (decisão
        // D11): em vez de só mostrar o erro, leva para o login com o e-mail
        // preenchido — que é o que a pessoa vai fazer em seguida.
        if (err?.status === 409 && err?.error?.code === 'email_already_registered') {
          this.loginForm.patchValue({ email: value.email });
          this.mode.set('login');
        }

        this.toastr.error(message);
      },
    });
  }

  /** Volta para a compra interrompida, ou para a lista de ingressos do cliente. */
  private goAfterAuth(): void {
    const intent = this.auth.consumeIntent();
    this.router.navigateByUrl(intent ?? `/e/${this.tenantSlug}`);
  }
}
