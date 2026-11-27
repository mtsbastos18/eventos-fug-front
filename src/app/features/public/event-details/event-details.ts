import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EventService } from '../../../core/services/event';
import { EventModel } from '../../../shared/models/event';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { SafeHtmlPipe } from '../../../shared/pipes/safe-html.pipe';
import { TenantService } from '../../../core/services/tenant';
import { TicketShowcaseComponent } from '../ticket-showcase/ticket-showcase';
import { PublicFooterComponent } from '../../../shared/components/public-footer/public-footer';
import { EventCoverPipe } from '../../../shared/pipes/event-cover.pipe';
import { BrandMarkComponent } from '../../../shared/components/brand-mark/brand-mark';
import { ToastrService } from 'ngx-toastr';

@Component({
  selector: 'app-event-details',
  imports: [
    CommonModule,
    NavbarComponent,
    RouterLink,
    SafeHtmlPipe,
    TicketShowcaseComponent,
    PublicFooterComponent,
    EventCoverPipe,
    BrandMarkComponent,
  ],
  templateUrl: './event-details.html',
  styleUrl: './event-details.css',
})
export class EventDetailsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private eventService = inject(EventService);
  private tenantService = inject(TenantService);
  private toastr = inject(ToastrService);

  get tenantSlug(): string {
    return this.tenantService.currentTenant()?.slug ?? '';
  }

  get tenantSiteUrl(): string | null {
    return this.tenantService.currentTenant()?.site_url ?? null;
  }

  get tenantName(): string {
    return this.tenantService.currentTenant()?.name ?? '';
  }

  // Os três recursos abaixo (mapa, agenda e compartilhar) estão DESATIVADOS no
  // template — serão vendidos como opcionais. Para religar, descomente os
  // trechos marcados com "DESATIVADO" em event-details.html.

  /** Busca do local no Google Maps — o evento só guarda o nome do local. */
  get mapsUrl(): string | null {
    const location = this.event?.location?.trim();
    return location
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`
      : null;
  }

  /**
   * Link do Google Agenda com o evento preenchido. A data vem em UTC com o
   * horário local "congelado" (o resto da tela também a exibe em UTC), então
   * vai sem fuso, como horário local de quem abre. O evento não tem horário de
   * término cadastrado: a agenda recebe 1 hora de duração.
   */
  get calendarUrl(): string | null {
    if (!this.event?.date) return null;
    const start = new Date(this.event.date);
    if (isNaN(start.getTime())) return null;
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, '');
    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: this.event.title,
      dates: `${fmt(start)}/${fmt(end)}`,
      details: location.href,
      location: this.event.location ?? '',
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  }

  /** Compartilhamento nativo do celular; no computador, copia o link. */
  async share(): Promise<void> {
    const url = location.href;
    const title = this.event?.title ?? '';
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Pessoa fechou a folha de compartilhamento: nada a fazer.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      this.toastr.success('Link do evento copiado.');
    } catch {
      this.toastr.error('Não foi possível copiar o link.');
    }
  }

  event: EventModel | null = null;
  /** O link "Todos os eventos" só aparece se houver outro evento para ver. */
  showAllEventsLink = false;
  isLoading = true;
  error = '';

  ngOnInit(): void {
    this.eventService
      .hasMultiplePublicEvents()
      .subscribe((multiple) => (this.showAllEventsLink = multiple));
    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam) {
      this.loadEventDetails(idParam);
    } else {
      this.error = 'ID do evento não fornecido.';
      this.isLoading = false;
    }
  }

  loadEventDetails(id: string) {
    this.isLoading = true;
    this.eventService.getPublicEventById(id).subscribe({
      next: (data) => {
        this.event = data;
        this.isLoading = false;
      },
      error: (err) => {
        this.error = 'Não foi possível carregar os detalhes do evento.';
        this.isLoading = false;
        console.error(err);
      },
    });
  }

  cleanDescription(html: string) {
    if (!html) return '';
    // Substitui todos os non-breaking spaces por espaços normais, quebras de linha por <br> e parágrafos vazios por <p><br></p>
    return html
      .replace(/&nbsp;/g, ' ')
      .replace(/\n/g, '<br>')
      .replace(/<p[^>]*><\/p>/g, '<p><br></p>');
  }
}
