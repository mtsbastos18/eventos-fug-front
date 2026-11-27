import { Component, input } from '@angular/core';
import { EventModel } from '../../models/event';
import { EVENT_COVER_PLACEHOLDER, EventCoverPipe } from '../../pipes/event-cover.pipe';

/**
 * Banner do evento em duas camadas: a própria capa ampliada e desfocada ao fundo,
 * e a capa nítida centralizada por cima.
 */
@Component({
  selector: 'app-event-cover-banner',
  imports: [EventCoverPipe],
  templateUrl: './event-cover-banner.html',
  styleUrl: './event-cover-banner.css',
})
export class EventCoverBannerComponent {
  readonly event = input.required<EventModel>();
  readonly alt = input('Banner do evento');

  readonly coverPlaceholder = EVENT_COVER_PLACEHOLDER;

  /** Arquivo da capa sumiu do storage: mostra a imagem padrão em vez do ícone quebrado. */
  useFallback(event: Event): void {
    const img = event.target as HTMLImageElement;
    const picture = img.parentElement;
    picture?.querySelectorAll('source').forEach((source) => source.remove());
    if (img.src !== this.coverPlaceholder) {
      img.src = this.coverPlaceholder;
    }
  }
}
