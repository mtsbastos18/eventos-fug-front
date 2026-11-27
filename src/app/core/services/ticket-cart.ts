import { Injectable, computed, signal } from '@angular/core';

export interface CartLine {
  batchId: number;
  typeId: number;
  typeName: string;
  batchName: string;
  unitPrice: number;
  quantity: number;
}

export interface Cart {
  tenantSlug: string;
  eventId: number;
  eventTitle: string;
  lines: CartLine[];
  /** Link de acesso com que a pessoa chegou; sobrevive ao desvio de login junto com o carrinho. */
  accessCode?: string | null;
}

/**
 * Seleção de ingressos entre a vitrine e o checkout (SDD-venda-ingressos §8.3).
 *
 * Persistida em `localStorage` de propósito: entre escolher os ingressos e
 * preencher os dados, a pessoa pode ser mandada para o login. Guardar só em
 * memória faria a seleção evaporar exatamente no momento em que ela estava
 * decidida a comprar.
 *
 * Não é fonte de verdade de preço: o servidor recalcula tudo (risco S1). O que
 * está aqui serve para montar a tela e o corpo da requisição.
 */
@Injectable({ providedIn: 'root' })
export class TicketCartService {
  private static readonly KEY = 'storia_cart';

  readonly cart = signal<Cart | null>(this.read());

  readonly total = computed(() => {
    const cart = this.cart();
    if (!cart) return 0;
    return cart.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  });

  readonly quantity = computed(() => {
    const cart = this.cart();
    if (!cart) return 0;
    return cart.lines.reduce((sum, line) => sum + line.quantity, 0);
  });

  set(cart: Cart): void {
    this.cart.set(cart);
    try {
      localStorage.setItem(TicketCartService.KEY, JSON.stringify(cart));
    } catch {
      // Navegador sem storage: a compra ainda funciona enquanto a aba viver.
    }
  }

  clear(): void {
    this.cart.set(null);
    localStorage.removeItem(TicketCartService.KEY);
  }

  /** A seleção só vale para o evento em que foi feita. */
  isFor(tenantSlug: string, eventId: number): boolean {
    const cart = this.cart();
    return !!cart && cart.tenantSlug === tenantSlug && cart.eventId === eventId;
  }

  private read(): Cart | null {
    try {
      const raw = localStorage.getItem(TicketCartService.KEY);
      return raw ? (JSON.parse(raw) as Cart) : null;
    } catch {
      return null;
    }
  }
}
