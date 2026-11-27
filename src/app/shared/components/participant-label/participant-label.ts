import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Participant } from '../../models/participant';
import { LabelConfig } from '../../models/label-print';
import { QrCodeComponent } from '../qr-code/qr-code';

/**
 * Uma etiqueta de credenciamento. Usada pela pré-visualização de impressão em
 * lote e pela impressão automática no check-in por QR Code — mantém o layout
 * idêntico nos dois fluxos.
 */
@Component({
  selector: 'app-participant-label',
  imports: [CommonModule, QrCodeComponent],
  templateUrl: './participant-label.html',
  styleUrl: './participant-label.css',
  host: {
    '[class.label--29x90]': "(config?.labelSize || '29x90') === '29x90'",
    '[class.label--38x90]': "config?.labelSize === '38x90'",
    '[style.text-align]': 'config?.align',
  },
})
export class ParticipantLabelComponent {
  @Input({ required: true }) participant!: Participant;
  @Input() eventTitle = '';
  @Input() config: LabelConfig | null = null;

  get displayName(): string {
    const name = this.participant?.name ?? '';
    return this.config?.nameFormat === 'first' ? name.split(' ')[0] : name;
  }
}
