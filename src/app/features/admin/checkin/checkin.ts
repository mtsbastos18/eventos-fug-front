import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { ZXingScannerModule } from '@zxing/ngx-scanner';
import { BarcodeFormat } from '@zxing/library';
import { EventService } from '../../../core/services/event';
import { downloadTotemLauncher } from '../totem/totem-launcher';
import { EventModel } from '../../../shared/models/event';
import { NavbarComponent } from '../../../shared/components/navbar/navbar';
import { ParticipantLabelComponent } from '../../../shared/components/participant-label/participant-label';
import { Participant } from '../../../shared/models/participant';
import { LabelConfig, loadLabelPrintConfig } from '../../../shared/models/label-print';

const AUTO_PRINT_STORAGE_KEY = 'checkin-auto-print';
const INPUT_MODE_STORAGE_KEY = 'checkin-input-mode';

/**
 * `camera`: leitura pela webcam/câmera do celular (zxing).
 * `scanner`: leitor USB de mesa (ex.: GT-9800H) em modo teclado — ele "digita"
 * o conteúdo do QR e aperta Enter num campo que fica sempre em foco.
 */
export type CheckinInputMode = 'camera' | 'scanner';
const PRINTING_BODY_CLASS = 'checkin-label-printing';

@Component({
  selector: 'app-checkin',
  imports: [CommonModule, FormsModule, RouterLink, ZXingScannerModule, NavbarComponent, ParticipantLabelComponent],
  templateUrl: './checkin.html',
  styleUrl: './checkin.css',
})
export class CheckinComponent implements OnInit, AfterViewInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private eventService = inject(EventService);
  private toastr = inject(ToastrService);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('printArea') private printAreaRef?: ElementRef<HTMLElement>;
  @ViewChild('scannerInput') private scannerInputRef?: ElementRef<HTMLInputElement>;

  eventId!: number;
  event: EventModel | null = null;

  allowedFormats = [BarcodeFormat.QR_CODE];
  availableDevices: MediaDeviceInfo[] = [];
  currentDevice: MediaDeviceInfo | undefined;
  hasCameraPermission = true;
  hasDevices = true;

  /** Bloqueia novas leituras enquanto uma requisição está em andamento ou em cooldown. */
  isProcessing = false;

  lastCheckin: { name: string; success: boolean; participant?: Participant } | null = null;

  inputMode: CheckinInputMode = this.readInputModePreference();
  /** Campo do leitor USB está em foco — sem foco, a leitura se perde. */
  scannerReady = false;

  /** Imprime a etiqueta do participante assim que o check-in pelo QR é confirmado. */
  autoPrint = this.readAutoPrintPreference();
  labelConfig: LabelConfig = loadLabelPrintConfig();
  /** Participante cuja etiqueta está montada na área de impressão. */
  labelToPrint: Participant | null = null;

  private readonly onAfterPrint = () => {
    document.body.classList.remove(PRINTING_BODY_CLASS);
    this.focusScanner();
  };

  /**
   * No modo leitor, qualquer clique fora de um controle devolve o foco ao campo
   * de captura — o operador não precisa lembrar de clicar nele antes de ler.
   */
  private readonly onDocumentClick = (e: MouseEvent) => {
    if (this.inputMode !== 'scanner') {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, select, textarea, button, a, label')) {
      return;
    }
    this.focusScanner();
  };

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) {
      return;
    }
    this.eventId = +idParam;

    this.eventService.getEventById(this.eventId).subscribe({
      next: (eventData) => (this.event = eventData),
      error: () => this.toastr.error('Não foi possível carregar os detalhes do evento.', 'Erro'),
    });
  }

  ngAfterViewInit(): void {
    // A área de impressão vira filha direta do <body>: assim o CSS de impressão
    // (styles.css) consegue esconder todo o resto da aplicação — navbar, layout
    // do admin, scanner — e deixar só a etiqueta no papel.
    const area = this.printAreaRef?.nativeElement;
    if (area) {
      document.body.appendChild(area);
    }
    window.addEventListener('afterprint', this.onAfterPrint);
    document.addEventListener('click', this.onDocumentClick);
    this.focusScanner();
  }

  ngOnDestroy(): void {
    window.removeEventListener('afterprint', this.onAfterPrint);
    document.removeEventListener('click', this.onDocumentClick);
    document.body.classList.remove(PRINTING_BODY_CLASS);
    this.printAreaRef?.nativeElement.remove();
  }

  /** Baixa o .bat que abre o totem deste evento com impressão direta (sem janela do Windows). */
  downloadTotemLauncher(): void {
    downloadTotemLauncher(this.eventId, this.event?.title ?? '');
    this.toastr.info(
      'Copie o arquivo para o totem (Windows) e abra com dois cliques. A impressora da etiqueta precisa ser a padrão do Windows.',
      'Atalho do totem baixado',
      { timeOut: 9000 },
    );
  }

  onCamerasFound(devices: MediaDeviceInfo[]): void {
    this.availableDevices = devices;
    const backCamera = devices.find((d) => /back|tras/i.test(d.label));
    this.currentDevice = backCamera ?? devices[devices.length - 1];
  }

  onCamerasNotFound(): void {
    this.hasDevices = false;
    this.toastr.error('Nenhuma câmera foi encontrada neste dispositivo.', 'Câmera indisponível');
  }

  onPermissionResponse(hasPermission: boolean): void {
    this.hasCameraPermission = hasPermission;
    if (!hasPermission) {
      this.toastr.error(
        'Permissão de câmera negada. Utilize o check-in manual pela listagem de inscritos.',
        'Câmera bloqueada',
      );
    }
  }

  onInputModeChange(mode: CheckinInputMode): void {
    this.inputMode = mode;
    try {
      localStorage.setItem(INPUT_MODE_STORAGE_KEY, mode);
    } catch {
      // Sem localStorage: a escolha vale só para esta sessão.
    }
    this.focusScanner();
  }

  /** Enter enviado pelo leitor USB ao fim de cada leitura. */
  onScannerEnter(input: HTMLInputElement): void {
    const value = input.value.trim();
    input.value = '';
    if (!value) {
      return;
    }
    if (this.isProcessing) {
      this.toastr.warning('Aguarde a leitura anterior terminar e leia de novo.', 'Leitura ignorada');
      return;
    }
    this.onScanSuccess(value);
  }

  focusScanner(): void {
    if (this.inputMode !== 'scanner') {
      return;
    }
    // Um tick para o campo existir quando o modo acabou de ser trocado.
    setTimeout(() => this.scannerInputRef?.nativeElement.focus(), 0);
  }

  onScanSuccess(token: string): void {
    if (this.isProcessing) {
      return;
    }
    this.isProcessing = true;

    this.eventService.checkinByToken(this.eventId, token).subscribe({
      next: (res) => {
        const participant: Participant | undefined = res?.participant;
        this.lastCheckin = { name: participant?.name ?? 'Participante', success: true, participant };
        this.toastr.success(res?.message || 'Check-in realizado com sucesso!', 'Entrada confirmada');
        if (this.autoPrint && participant) {
          this.printLabel(participant);
        }
        this.armCooldown();
      },
      error: (err) => {
        const message = err?.error?.message || 'Não foi possível confirmar o check-in.';
        // Em "Check-in já realizado" a API devolve o participante: a etiqueta
        // não sai sozinha (evita duplicata), mas fica disponível para reimpressão.
        const participant: Participant | undefined = err?.error?.participant;
        this.lastCheckin = { name: participant?.name ?? '', success: false, participant };
        this.toastr.error(message, 'Check-in inválido');
        this.armCooldown();
      },
    });
  }

  /**
   * Monta a etiqueta na área de impressão e abre a impressão do navegador.
   * Sem diálogo de impressão só com o Chrome em modo quiosque
   * (`--kiosk-printing`), que envia direto para a impressora padrão.
   */
  printLabel(participant: Participant): void {
    // Relê a configuração a cada impressão: o operador pode tê-la ajustado em
    // outra aba (tela de etiquetas) com o check-in aberto.
    this.labelConfig = loadLabelPrintConfig();
    this.labelToPrint = participant;
    this.cdr.detectChanges();

    // Um tick para o QR Code (desenho assíncrono no canvas) ficar pronto.
    setTimeout(() => {
      document.body.classList.add(PRINTING_BODY_CLASS);
      window.print();
    }, 100);
  }

  onAutoPrintChange(enabled: boolean): void {
    this.autoPrint = enabled;
    try {
      localStorage.setItem(AUTO_PRINT_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Sem localStorage (modo privado): a preferência vale só para esta sessão.
    }
  }

  private readInputModePreference(): CheckinInputMode {
    try {
      return localStorage.getItem(INPUT_MODE_STORAGE_KEY) === 'scanner' ? 'scanner' : 'camera';
    } catch {
      return 'camera';
    }
  }

  private readAutoPrintPreference(): boolean {
    try {
      return localStorage.getItem(AUTO_PRINT_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  }

  /**
   * A câmera relê o mesmo QR enquanto ele está na frente dela, daí a pausa de 2 s.
   * O leitor USB só lê quando o operador aperta o gatilho/aproxima o ingresso,
   * então ali a pausa é curta para não perder a fila andando.
   */
  private armCooldown(): void {
    setTimeout(() => {
      this.isProcessing = false;
      this.cdr.detectChanges();
    }, this.inputMode === 'scanner' ? 300 : 2000);
  }
}
