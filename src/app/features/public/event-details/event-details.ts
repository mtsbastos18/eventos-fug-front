import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EventService } from '../../../core/services/event';
import { EventModel } from '../../../shared/models/event';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { SafeHtmlPipe } from '../../../shared/pipes/safe-html.pipe';
import { EventCoverBannerComponent } from '../../../shared/components/event-cover-banner/event-cover-banner';
import { TenantService } from '../../../core/services/tenant';
import { TicketShowcaseComponent } from '../ticket-showcase/ticket-showcase';

@Component({
  selector: 'app-event-details',
  imports: [
    CommonModule,
    NavbarComponent,
    RouterLink,
    SafeHtmlPipe,
    EventCoverBannerComponent,
    TicketShowcaseComponent,
  ],
  templateUrl: './event-details.html',
  styleUrl: './event-details.css',
})
export class EventDetailsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private eventService = inject(EventService);
  private tenantService = inject(TenantService);

  get tenantSlug(): string {
    return this.tenantService.currentTenant()?.slug ?? '';
  }

  get tenantSiteUrl(): string | null {
    return this.tenantService.currentTenant()?.site_url ?? null;
  }

  event: EventModel | null = null;
  isLoading = true;
  error = '';

  ngOnInit(): void {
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
