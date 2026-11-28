import { afterNextRender, Component, computed, DestroyRef, inject, Injector, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { NgxMaskDirective, provideNgxMask } from 'ngx-mask';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';

type Step = 'email' | 'code' | 'register';

/** Espera entre reenvios do código — o backend também limita a rota. */
const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Entrada e cadastro do participante, sem senha (SDD-venda-ingressos §8.1).
 *
 * A pessoa só informa o e-mail. Se já tem conta, recebe um código de 6
 * dígitos; se não tem, segue para o cadastro e sai logada. Assim ela não
 * precisa saber, antes de começar, se já se cadastrou alguma vez.
 */
@Component({
  selector: 'app-customer-auth',
  imports: [CommonModule, ReactiveFormsModule, NavbarComponent, NgxMaskDirective],
  providers: [provideNgxMask()],
  templateUrl: './customer-auth.html',
})
export class CustomerAuthComponent implements OnInit {
  private fb = inject(FormBuilder);
  private auth = inject(CustomerAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private toastr = inject(ToastrService);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  tenantSlug = '';
  step = signal<Step>('email');
  isLoading = signal(false);
  email = signal('');
  resendIn = signal(0);
  private resendTimer?: ReturnType<typeof setInterval>;

  emailForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
  });

  codeForm: FormGroup = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  /** Espelho do valor do código para desenhar as 6 caixas. */
  readonly codeSlots = Array.from({ length: 6 });
  codeValue = signal('');
  codeFocused = signal(false);
  readonly activeSlot = computed(() => Math.min(this.codeValue().length, this.codeSlots.length - 1));

  registerForm: FormGroup = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255)]],
    document: ['', [Validators.required]],
    phone: [''],
  });

  ngOnInit(): void {
    this.tenantSlug = this.route.parent?.snapshot.paramMap.get('tenantSlug') ?? '';
    this.destroyRef.onDestroy(() => this.stopResendTimer());

    // `reset()` depois de um código errado também precisa limpar as caixas.
    this.codeForm.controls['code'].valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.codeValue.set(value ?? ''));

    // Já logado e caiu aqui: manda para onde ele queria ir.
    if (this.auth.ensureValidSession()) {
      this.goAfterAuth();
    }
  }

  submitEmail(): void {
    if (this.emailForm.invalid) {
      this.emailForm.markAllAsTouched();
      return;
    }

    this.requestCode(this.emailForm.value.email.trim());
  }

  submitCode(): void {
    if (this.codeForm.invalid) {
      this.codeForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.auth.verifyCode(this.email(), this.codeForm.value.code).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.goAfterAuth();
      },
      error: (err) => {
        this.isLoading.set(false);
        this.codeForm.reset();
        this.toastr.error(err?.error?.message ?? 'Não foi possível entrar.');
      },
    });
  }

  /** Só dígitos; com os 6 preenchidos (digitados ou colados) já envia. */
  onCodeInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, 6);

    if (digits !== input.value) input.value = digits;
    this.codeForm.controls['code'].setValue(digits);

    if (digits.length === 6 && !this.isLoading()) {
      this.submitCode();
    }
  }

  resendCode(): void {
    if (this.resendIn() > 0) return;
    this.requestCode(this.email());
  }

  submitRegister(): void {
    if (this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    // `tenant_slug` só serve para o e-mail de verificação citar onde a conta
    // nasceu (decisão D11) — a conta em si é da plataforma.
    this.auth
      .register({ ...this.registerForm.value, email: this.email(), tenant_slug: this.tenantSlug })
      .subscribe({
        next: () => {
          this.isLoading.set(false);
          this.toastr.success('Conta criada. Confirme seu e-mail quando puder.');
          this.goAfterAuth();
        },
        error: (err) => {
          this.isLoading.set(false);

          // Corrida: a conta passou a existir entre o passo do e-mail e o
          // cadastro (outra aba, por exemplo). O caminho é entrar com código.
          if (err?.status === 409 && err?.error?.code === 'email_already_registered') {
            this.requestCode(this.email());
            return;
          }

          this.toastr.error(err?.error?.message ?? 'Não foi possível criar a conta.');
        },
      });
  }

  changeEmail(): void {
    this.stopResendTimer();
    this.codeForm.reset();
    this.goTo('email', 'auth-email');
  }

  private requestCode(email: string): void {
    this.isLoading.set(true);
    this.auth.start(email, this.tenantSlug).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.email.set(email);

        if (res.status === 'register') {
          this.goTo('register', 'reg-name');
          return;
        }

        this.codeForm.reset();
        this.goTo('code', 'auth-code');
        this.startResendTimer();
      },
      error: (err) => {
        this.isLoading.set(false);
        const message = err?.status === 429
          ? 'Muitas tentativas. Aguarde um minuto e tente de novo.'
          : err?.error?.message ?? 'Não foi possível continuar.';
        this.toastr.error(message);
      },
    });
  }

  /**
   * Troca de passo e foca o primeiro campo. O `autofocus` do template só age
   * no carregamento da página, não em conteúdo que entra por `*ngIf`.
   */
  private goTo(step: Step, focusId: string): void {
    this.step.set(step);
    afterNextRender(() => document.getElementById(focusId)?.focus(), { injector: this.injector });
  }

  private startResendTimer(): void {
    this.stopResendTimer();
    this.resendIn.set(RESEND_COOLDOWN_SECONDS);
    this.resendTimer = setInterval(() => {
      this.resendIn.update((s) => s - 1);
      if (this.resendIn() <= 0) this.stopResendTimer();
    }, 1000);
  }

  private stopResendTimer(): void {
    if (this.resendTimer) clearInterval(this.resendTimer);
    this.resendTimer = undefined;
    this.resendIn.set(0);
  }

  /** Volta para a compra interrompida, ou para a página do cliente. */
  private goAfterAuth(): void {
    const intent = this.auth.consumeIntent();
    this.router.navigateByUrl(intent ?? `/e/${this.tenantSlug}`);
  }
}
