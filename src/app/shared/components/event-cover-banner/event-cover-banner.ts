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
}
