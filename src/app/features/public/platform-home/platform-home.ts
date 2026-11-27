import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TenantService } from '../../../core/services/tenant';
import { TenantThemeService } from '../../../core/services/tenant-theme';

interface DemoBrand {
  name: string;
  mono: string;
  ev: string;
  url: string;
  c: string;
  soft: string;
  on: string;
}

interface DemoPerson {
  name: string;
  sub: string;
  inside: boolean;
  time?: string;
}

/** Dados do WhatsApp comercial. Cada botão leva uma frase que identifica de onde a pessoa veio. */
const WHATSAPP_NUMERO = '5551935059752';

/**
 * Página institucional da raiz do site (landing da plataforma). É o único lugar
 * público onde a marca da plataforma aparece (ver SDD 1.2/10.6).
 *
 * As "telas" do produto são ilustrações animadas: a marca do cliente troca
 * sozinha, o checkout simula a aprovação do PIX, o check-in confirma entradas
 * e o envio de certificados avança. Nada disso fala com a API.
 */
@Component({
  selector: 'app-platform-home',
  imports: [CommonModule, RouterLink],
  templateUrl: './platform-home.html',
  styleUrl: './platform-home.css',
})
export class PlatformHomeComponent implements OnInit, OnDestroy {
  private tenantService = inject(TenantService);
  private theme = inject(TenantThemeService);
  private timers: ReturnType<typeof setInterval>[] = [];

  readonly brands: DemoBrand[] = [
    { name: 'Oktober Summit', mono: 'OS', ev: 'Oktober Summit 2026', url: 'eventos.oktobersummit.com.br', c: '#1C0783', soft: '#ebe8f7', on: '#fff' },
    { name: 'IA Unicórnio da Gestão', mono: 'IA', ev: 'IA na Gestão 2026', url: 'eventos.iaunicornio.com.br', c: '#063549', soft: '#e3eef2', on: '#fff' },
    { name: 'Seminário GAV RS', mono: 'GA', ev: 'Seminário GAV RS', url: 'seminariogavrs.com.br', c: '#5366F3', soft: '#eaedff', on: '#fff' },
    { name: 'Mostra Criativa', mono: 'MC', ev: 'Mostra Criativa 2026', url: 'mostracriativa.com.br', c: '#F0B429', soft: '#fff5dc', on: '#16171d' },
  ];
  readonly cycleSteps = ['Criar', 'Publicar', 'Vender', 'Check-in', 'Etiquetas', 'Certificados', 'Pós-evento'];

  brandIndex = signal(0);
  brand = computed(() => this.brands[this.brandIndex()]);
  private userPicked = false;

  cycleIndex = signal(0);

  // Checkout
  private secs = 29 * 60 + 41;
  timerText = signal('29:41');
  private coPhase = 0;
  paymentStep = signal(false);
  payText = signal('Ir para o pagamento');
  toastVisible = signal(false);

  // Check-in
  private readonly initialPeople: DemoPerson[] = [
    { name: 'Ana Souza', sub: 'Inteira · Studio Aurora', inside: true, time: '09:41' },
    { name: 'Bruno Lima', sub: 'Inteira · Studio Aurora', inside: false },
    { name: 'Carla Mendes', sub: 'Meia-entrada · Prefeitura de Parobé', inside: true, time: '09:38' },
    { name: 'Diego Ferreira', sub: 'Cortesia · Palestrante', inside: true, time: '09:12' },
    { name: 'Elisa Rocha', sub: 'Estudante parceiro · Faccat', inside: false },
  ];
  people = signal<DemoPerson[]>(this.initialPeople.map((p) => ({ ...p })));
  flashIndex = signal(-1);
  checkedIn = signal(214);
  scanTitle = signal('Entrada confirmada');
  scanText = signal('Ana Souza · Inteira');
  private ciPhase = 0;
  private minute = 42;

  // Certificados
  certSent = signal(154);
  certDone = computed(() => this.certSent() >= 214);

  readonly qr7 = this.qrCells(7);
  readonly qr11 = this.qrCells(11);

  readonly whatsappFloat = this.waLink(
    'Olá! Vim pelo botão de WhatsApp da landing page Muvens Eventos e quero tirar uma dúvida.',
  );
  readonly whatsappMenu = this.waLink(
    'Olá! Vim pelo menu da landing page Muvens Eventos e quero falar com um especialista.',
  );
  readonly whatsappHero = this.waLink(
    'Olá! Vim pelo topo da landing page Muvens Eventos e quero falar com um especialista sobre a plataforma.',
  );
  readonly whatsappClose = this.waLink(
    'Olá! Vim pelo final da landing page Muvens Eventos e quero conhecer a plataforma com um evento meu.',
  );

  ngOnInit(): void {
    this.tenantService.currentTenant.set(null);
    this.theme.reset();

    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    this.timers.push(
      setInterval(() => {
        if (!this.userPicked) this.brandIndex.set((this.brandIndex() + 1) % this.brands.length);
      }, 3200),
      setInterval(() => this.cycleIndex.set((this.cycleIndex() + 1) % this.cycleSteps.length), 1100),
      setInterval(() => this.checkoutTick(), 1000),
      setInterval(() => this.checkinTick(), 1300),
      setInterval(() => this.certTick(), 1600),
    );
  }

  ngOnDestroy(): void {
    this.timers.forEach((t) => clearInterval(t));
  }

  pickBrand(index: number): void {
    this.userPicked = true;
    this.brandIndex.set(index);
  }

  scrollTo(id: string, event: Event): void {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  initials(name: string): string {
    return name
      .split(' ')
      .map((w) => w[0])
      .join('');
  }

  private waLink(message: string): string {
    return `https://wa.me/${WHATSAPP_NUMERO}?text=${encodeURIComponent(message)}`;
  }

  private checkoutTick(): void {
    this.secs = this.secs > 29 * 60 ? this.secs - 1 : 29 * 60 + 41;
    const mm = String(Math.floor(this.secs / 60)).padStart(2, '0');
    const ss = String(this.secs % 60).padStart(2, '0');
    this.timerText.set(`${mm}:${ss}`);

    this.coPhase = (this.coPhase + 1) % 8;
    if (this.coPhase === 3) {
      this.paymentStep.set(true);
      this.payText.set('Aguardando PIX…');
    }
    if (this.coPhase === 5) {
      this.toastVisible.set(true);
      this.payText.set('Pedido confirmado');
    }
    if (this.coPhase === 0) {
      this.toastVisible.set(false);
      this.paymentStep.set(false);
      this.payText.set('Ir para o pagamento');
    }
  }

  private checkinTick(): void {
    this.ciPhase++;
    if (this.ciPhase % 2) return;

    const people = this.people();
    const idx = [1, 4].find((k) => !people[k].inside);
    if (idx === undefined) {
      // Recomeça a demonstração.
      this.people.set(this.initialPeople.map((p) => ({ ...p })));
      this.checkedIn.set(214);
      this.minute = 42;
      this.flashIndex.set(-1);
      this.scanTitle.set('Aponte para o QR code');
      this.scanText.set('Aguardando leitura…');
      return;
    }

    const next = people.map((p, k) => (k === idx ? { ...p, inside: true, time: `09:${this.minute++}` } : p));
    this.people.set(next);
    this.checkedIn.set(this.checkedIn() + 1);
    this.scanTitle.set('Entrada confirmada');
    this.scanText.set(`${next[idx].name} · ${next[idx].sub.split(' · ')[0]}`);
    this.flashIndex.set(-1);
    setTimeout(() => this.flashIndex.set(idx));
  }

  private certTick(): void {
    const c = this.certSent();
    this.certSent.set(c >= 214 ? 120 : Math.min(214, c + 9));
  }

  /** QR code decorativo: padrão fixo com os três marcadores de canto. */
  private qrCells(seed: number): { x: number; y: number }[] {
    let s = seed;
    const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    const cells: { x: number; y: number }[] = [];
    for (let y = 0; y < 21; y++) {
      for (let x = 0; x < 21; x++) {
        const inFinder = (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
        if (!inFinder && rnd() > 0.52) cells.push({ x, y });
      }
    }
    return cells;
  }
}
