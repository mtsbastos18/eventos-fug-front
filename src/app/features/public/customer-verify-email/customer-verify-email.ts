import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { CustomerAuthService } from '../../../core/services/customer-auth';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';

/**
 * Confirmação de e-mail da conta do participante (SDD-venda-ingressos §7.1).
 *
 * Chega pelo link do e-mail de cadastro, com `?token=&email=`. Fica fora do
 * path do cliente porque os e-mails de conta são da PLATAFORMA (decisão D11) e
 * não sabem de qual organizador a pessoa veio.
 */
@Component({
  selector: 'app-customer-verify-email',
  imports: [CommonModule, NavbarComponent],
  templateUrl: './customer-verify-email.html',
})
export class CustomerVerifyEmailComponent implements OnInit {
  private auth = inject(CustomerAuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  isLoading = signal(true);
  message = signal('');

  ngOnInit(): void {
    const token = this.route.snapshot.queryParamMap.get('token') ?? '';
    const email = this.route.snapshot.queryParamMap.get('email') ?? '';

    this.auth.verifyEmail(email, token).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.message.set(res.message);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.message.set(err?.error?.message ?? 'Link inválido ou expirado. Peça um novo.');
      },
    });
  }

  continue(): void {
    this.router.navigate(['/']);
  }
}
