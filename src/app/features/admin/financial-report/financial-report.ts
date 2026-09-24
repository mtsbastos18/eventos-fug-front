import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FinancialReport, SalesAdminService } from '../../../core/services/sales-admin';

/**
 * Resumo financeiro do evento (SDD-venda-ingressos §8.2, §7.9).
 *
 * Um cuidado de redação que importa: com a decisão D16 o dinheiro cai direto na
 * conta do cliente, então o líquido NÃO é "a receber" — já está com ele. Chamar
 * de "a receber" criaria expectativa de um repasse que não existe mais.
 */
@Component({
  selector: 'app-financial-report',
  imports: [CommonModule, RouterLink],
  templateUrl: './financial-report.html',
})
export class FinancialReportComponent implements OnInit {
  private sales = inject(SalesAdminService);
  private route = inject(ActivatedRoute);

  eventId = 0;
  report = signal<FinancialReport | null>(null);
  isLoading = signal(true);

  ngOnInit(): void {
    this.eventId = Number(this.route.snapshot.paramMap.get('id'));

    this.sales.financial(this.eventId).subscribe({
      next: (report) => {
        this.report.set(report);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  /** Maior receita diária, para dimensionar as barras do gráfico. */
  maxDailyRevenue(): number {
    const daily = this.report()?.daily ?? [];
    return daily.reduce((max, day) => Math.max(max, day.revenue), 0);
  }

  barWidth(revenue: number): string {
    const max = this.maxDailyRevenue();
    return max > 0 ? `${Math.max(2, (revenue / max) * 100)}%` : '0%';
  }
}
