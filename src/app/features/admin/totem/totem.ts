import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { ZXingScannerModule } from '@zxing/ngx-scanner';
import { BarcodeFormat } from '@zxing/library';
import { EventService } from '../../../core/services/event';
import { TenantService } from '../../../core/services/tenant';
import { EventModel } from '../../../shared/models/event';
import { Participant } from '../../../shared/models/participant';
import { LabelConfig, loadLabelPrintConfig } from '../../../shared/models/label-print';
import { ParticipantLabelComponent } from '../../../shared/components/participant-label/participant-label';

/**
 * `start`: aguardando o operador iniciar (o toque libera tela cheia e câmera).
 * `home`: QR + CPF. Os demais são telas de resultado que voltam sozinhas ao início.
 */
type TotemState = 'start' | 'home' | 'busy' | 'confirm' | 'done' | 'already' | 'notfound' | 'invalid' | 'error';

/** `camera`: câmera do totem (zxing). `scanner`: leitor USB/embutido em modo teclado. */
type TotemInputMode = 'camera' | 'scanner';

const INPUT_MODE_KEY = 'totem-input-mode';
const DEVICE_KEY = 'totem-camera-device';
const PRINTING_BODY_CLASS = 'checkin-label-printing';
const CPF_LENGTH = 11;
const EXIT_HOLD_MS = 3000;

/** Quanto tempo cada tela de resultado fica visível antes de voltar ao início. */
const RESULT_TIMEOUT_MS: Partial<Record<TotemState, number>> = {
  confirm: 20000,
  done: 7000,
  already: 9000,
  notfound: 8000,
  invalid: 9000,
  error: 8000,
};
/** CPF digitado e abandonado é apagado — o próximo da fila não pode vê-lo. */
const IDLE_CPF_MS = 30000;

/**
 * Modo Totem: autoatendimento de credenciamento no totem do evento. O operador
 * entra no admin pelo próprio totem, abre esta tela e a deixa rodando; o
 * participante lê o QR do ingresso ou digita o CPF, a entrada é confirmada e a
 * etiqueta vai para a impressão do navegador (sem diálogo, o totem precisa de
 * Chrome em modo quiosque com `--kiosk-printing`).
 */
@Component({
  selector: 'app-totem',
  imports: [CommonModule, ZXingScannerModule, ParticipantLabelComponent],
  templateUrl: './totem.html',
  styleUrl: './totem.css',
})
export class TotemComponent implements OnInit, AfterViewInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private eventService = inject(EventService);
  private tenantService = inject(TenantService);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('printArea') private printAreaRef?: ElementRef<HTMLElement>;
  @ViewChild('scannerInput') private scannerInputRef?: ElementRef<HTMLInputElement>;

  eventId!: number;
  event: EventModel | null = null;
  readonly tenant = this.tenantService.currentTenant;

  state: TotemState = 'start';
  cpf = '';
  /** Participante encontrado pelo CPF, aguardando o "É você?". */
  candidate: Participant | null = null;
  /** Participante do resultado atual (boas-vindas, já retirada, inválido). */
  result: Participant | null = null;
  resultMessage = '';
  checkedInAt: string | null = null;
  countdown = 0;

  readonly keypad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];

  allowedFormats = [BarcodeFormat.QR_CODE];
  /** Leitor USB por padrão (o totem do cliente tem leitor); a câmera só se o operador escolher nos ajustes. */
  inputMode: TotemInputMode = this.readPref(INPUT_MODE_KEY) === 'camera' ? 'camera' : 'scanner';
  availableDevices: MediaDeviceInfo[] = [];
  currentDevice: MediaDeviceInfo | undefined;
  hasCamera = true;
  /** Câmera frontal/webcam: a prévia é espelhada para a pessoa se ver como num espelho. */
  mirrorPreview = true;
  showSettings = false;

  labelConfig: LabelConfig = loadLabelPrintConfig();
  labelToPrint: Participant | null = null;

  private resultTimer?: ReturnType<typeof setTimeout>;
  private countdownTimer?: ReturnType<typeof setInterval>;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private exitHoldTimer?: ReturnType<typeof setTimeout>;
  private wakeLock: { release: () => Promise<void> } | null = null;

  private readonly onAfterPrint = () => {
    document.body.classList.remove(PRINTING_BODY_CLASS);
    this.focusScanner();
  };

  private readonly onVisibilityChange = () => {
    // O navegador solta o wake lock quando a aba some; pede de novo ao voltar.
    if (document.visibilityState === 'visible' && this.state !== 'start') {
      this.requestWakeLock();
    }
  };

  ngOnInit(): void {
    this.eventId = Number(this.route.snapshot.paramMap.get('id'));
    this.eventService.getEventById(this.eventId).subscribe({
      next: (event) => (this.event = event),
      error: () => (this.event = null),
    });
  }

  ngAfterViewInit(): void {
    // Mesma técnica do check-in: a etiqueta vira filha direta do <body> para o
    // CSS de impressão (styles.css) esconder todo o resto da página.
    const area = this.printAreaRef?.nativeElement;
    if (area) {
      document.body.appendChild(area);
    }
    window.addEventListener('afterprint', this.onAfterPrint);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  ngOnDestroy(): void {
    this.clearTimers();
    clearTimeout(this.exitHoldTimer);
    window.removeEventListener('afterprint', this.onAfterPrint);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.body.classList.remove(PRINTING_BODY_CLASS);
    this.printAreaRef?.nativeElement.remove();
    this.wakeLock?.release().catch(() => undefined);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
  }

  // ---------------------------------------------------------------- início

  /** O toque do operador é o gesto que o navegador exige para tela cheia. */
  start(): void {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    this.requestWakeLock();
    this.goHome();
  }

  private requestWakeLock(): void {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<any> } };
    nav.wakeLock
      ?.request('screen')
      .then((lock) => (this.wakeLock = lock))
      .catch(() => undefined);
  }

  // ---------------------------------------------------------------- câmera

  get cameraEnabled(): boolean {
    return this.inputMode === 'camera' && this.state === 'home' && !this.showSettings;
  }

  onCamerasFound(devices: MediaDeviceInfo[]): void {
    this.availableDevices = devices;
    const saved = this.readPref(DEVICE_KEY);
    const device = devices.find((d) => d.deviceId === saved) ?? devices[0];
    this.selectDevice(device, false);
  }

  onCamerasNotFound(): void {
    this.hasCamera = false;
  }

  onPermissionResponse(granted: boolean): void {
    this.hasCamera = granted;
  }

  selectDevice(device: MediaDeviceInfo | undefined, persist = true): void {
    this.currentDevice = device;
    this.mirrorPreview = !/back|rear|tras|traseira|environment/i.test(device?.label ?? '');
    if (persist && device) {
      this.writePref(DEVICE_KEY, device.deviceId);
    }
  }

  setInputMode(mode: TotemInputMode): void {
    this.inputMode = mode;
    this.writePref(INPUT_MODE_KEY, mode);
    this.focusScanner();
  }

  onScan(raw: string): void {
    if (this.state !== 'home') {
      return;
    }
    this.checkinByToken(raw);
  }

  // ---------------------------------------------------------------- leitor USB / teclado físico

  focusScanner(): void {
    if (this.inputMode !== 'scanner' || this.state !== 'home' || this.showSettings) {
      return;
    }
    setTimeout(() => this.scannerInputRef?.nativeElement.focus(), 0);
  }

  /** O leitor "digita" o QR e aperta Enter. Um CPF digitado num teclado físico também cai aqui. */
  onScannerEnter(input: HTMLInputElement): void {
    const value = input.value.trim();
    input.value = '';
    if (!value || this.state !== 'home') {
      return;
    }
    const digits = value.replace(/\D/g, '');
    if (digits.length === CPF_LENGTH && digits === value.replace(/[.\-\s]/g, '')) {
      this.cpf = digits;
      this.searchCpf();
      return;
    }
    this.checkinByToken(value);
  }

  // ---------------------------------------------------------------- CPF

  get cpfDisplay(): string {
    const d = this.cpf;
    let out = d.slice(0, 3);
    if (d.length > 3) out += '.' + d.slice(3, 6);
    if (d.length > 6) out += '.' + d.slice(6, 9);
    if (d.length > 9) out += '-' + d.slice(9, 11);
    return out;
  }

  get cpfComplete(): boolean {
    return this.cpf.length === CPF_LENGTH;
  }

  get cpfInvalid(): boolean {
    return this.cpfComplete && !isValidCpf(this.cpf);
  }

  press(key: string): void {
    if (this.state !== 'home') {
      return;
    }
    if (key === 'clear') {
      this.cpf = '';
    } else if (key === 'back') {
      this.cpf = this.cpf.slice(0, -1);
    } else if (this.cpf.length < CPF_LENGTH) {
      this.cpf += key;
    }
    this.armIdle();
  }

  searchCpf(): void {
    if (!this.cpfComplete || this.cpfInvalid || this.state !== 'home') {
      return;
    }
    const cpf = this.cpf;
    this.state = 'busy';
    this.eventService.getEventParticipants(this.eventId, { search: cpf, filterType: 'cpf', perPage: 10 }).subscribe({
      next: (res) => {
        // A busca da listagem é por "contém"; o totem só aceita o CPF exato.
        const match = res.data.find((p) => (p.document ?? '').replace(/\D/g, '') === cpf);
        if (!match) {
          this.showResult('notfound');
          return;
        }
        this.candidate = match;
        this.showResult('confirm');
      },
      error: () => this.showResult('error', 'Não foi possível consultar agora.'),
    });
  }

  confirmCandidate(): void {
    const candidate = this.candidate;
    if (this.state !== 'confirm' || !candidate) {
      return;
    }
    if (!candidate.checkin_token) {
      this.showResult('error', 'Não foi possível concluir pelo totem.');
      return;
    }
    this.checkinByToken(candidate.checkin_token);
  }

  rejectCandidate(): void {
    this.goHome();
  }

  // ---------------------------------------------------------------- check-in

  private checkinByToken(token: string): void {
    this.state = 'busy';
    this.eventService.checkinByToken(this.eventId, token).subscribe({
      next: (res) => {
        const participant: Participant | undefined = res?.participant;
        this.result = participant ?? null;
        this.showResult('done');
        if (participant) {
          this.printLabel(participant);
        }
      },
      error: (err) => {
        const body = err?.error ?? {};
        this.result = body.participant ?? null;
        if (err?.status === 404) {
          this.showResult('notfound');
        } else if (body.checked_in_at) {
          // Já entrou: a etiqueta não sai de novo pelo totem (segunda via no balcão).
          this.checkedInAt = body.checked_in_at;
          this.showResult('already');
        } else if (body.ticket_status) {
          this.showResult('invalid', body.message);
        } else {
          this.showResult('error', body.message || 'Não foi possível confirmar a entrada.');
        }
      },
    });
  }

  private printLabel(participant: Participant): void {
    // Relê a configuração: o operador pode tê-la ajustado na tela de etiquetas.
    this.labelConfig = loadLabelPrintConfig();
    this.labelToPrint = participant;
    this.cdr.detectChanges();
    // Um tick para o QR da etiqueta (canvas) terminar de desenhar.
    setTimeout(() => {
      document.body.classList.add(PRINTING_BODY_CLASS);
      window.print();
    }, 150);
  }

  // ---------------------------------------------------------------- estados e tempos

  private showResult(state: TotemState, message = ''): void {
    this.clearTimers();
    this.state = state;
    this.resultMessage = message;
    if (state !== 'confirm') {
      this.cpf = '';
    }
    const timeout = RESULT_TIMEOUT_MS[state];
    if (timeout) {
      this.countdown = Math.round(timeout / 1000);
      this.countdownTimer = setInterval(() => {
        this.countdown = Math.max(0, this.countdown - 1);
        this.cdr.detectChanges();
      }, 1000);
      this.resultTimer = setTimeout(() => this.goHome(), timeout);
    }
  }

  goHome(): void {
    this.clearTimers();
    this.state = 'home';
    this.cpf = '';
    this.candidate = null;
    this.result = null;
    this.resultMessage = '';
    this.checkedInAt = null;
    this.focusScanner();
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    if (this.cpf) {
      this.idleTimer = setTimeout(() => {
        this.cpf = '';
        this.cdr.detectChanges();
      }, IDLE_CPF_MS);
    }
  }

  private clearTimers(): void {
    clearTimeout(this.resultTimer);
    clearInterval(this.countdownTimer);
    clearTimeout(this.idleTimer);
  }

  // ---------------------------------------------------------------- saída / ajustes do operador

  /** Segurar o logo por 3 s abre os ajustes — o participante não sai da tela por acidente. */
  holdStart(): void {
    clearTimeout(this.exitHoldTimer);
    this.exitHoldTimer = setTimeout(() => {
      this.showSettings = true;
      this.cdr.detectChanges();
    }, EXIT_HOLD_MS);
  }

  holdEnd(): void {
    clearTimeout(this.exitHoldTimer);
  }

  closeSettings(): void {
    this.showSettings = false;
    this.focusScanner();
  }

  exit(): void {
    this.router.navigate(['/admin/events', this.eventId, 'checkin']);
  }

  /** Atalho de teclado do operador para os ajustes (totens com teclado). */
  @HostListener('document:keydown', ['$event'])
  onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && e.shiftKey) {
      this.showSettings = !this.showSettings;
    }
  }

  /** No modo leitor, qualquer toque fora de um botão devolve o foco ao campo invisível. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target?.closest('button, select, input')) {
      this.focusScanner();
    }
  }

  @HostListener('document:contextmenu', ['$event'])
  onContextMenu(e: Event): void {
    e.preventDefault();
  }

  // ---------------------------------------------------------------- exibição

  /** "Maria S." — o suficiente para a pessoa se reconhecer sem expor o nome completo de terceiros. */
  maskedName(p: Participant | null): string {
    const parts = (p?.name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';
    const first = capitalize(parts[0]);
    const last = parts.length > 1 ? ` ${parts[parts.length - 1][0].toUpperCase()}.` : '';
    return first + last;
  }

  firstName(p: Participant | null): string {
    return capitalize((p?.name ?? '').trim().split(/\s+/)[0] ?? '');
  }

  maskedCpf(p: Participant | null): string {
    const d = (p?.document ?? '').replace(/\D/g, '');
    if (d.length !== CPF_LENGTH) return '';
    return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  }

  initial(p: Participant | null): string {
    return (p?.name ?? '?').trim().charAt(0).toUpperCase();
  }

  private readPref(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writePref(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Sem localStorage: a escolha vale só enquanto a tela estiver aberta.
    }
  }
}

function capitalize(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : '';
}

/** Dígitos verificadores do CPF — evita consultar a API com número digitado errado. */
export function isValidCpf(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }
  const digit = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) {
      sum += Number(cpf[i]) * (len + 1 - i);
    }
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}
