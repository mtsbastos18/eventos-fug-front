/**
 * Deriva, a partir da cor principal do cliente, as variações que a interface
 * usa (hover, fundo suave, texto legível, cor do texto sobre a marca).
 *
 * O cálculo de contraste segue a luminância relativa da WCAG 2.x: a cor do
 * cliente pode ser qualquer uma (inclusive amarelo-claro), então o texto em
 * cima dela é escolhido entre branco e quase-preto pelo maior contraste, e o
 * tom usado em links/texto é escurecido até atingir 4,5:1 sobre branco.
 */

type Rgb = [number, number, number];

const WHITE = '#ffffff';
const BLACK = '#000000';
const INK = '#18181b';

function parseHex(hex: string): Rgb | null {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-f]{6}$/i.test(h)) {
    return null;
  }
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

function toHex(rgb: Rgb): string {
  return (
    '#' +
    rgb
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** Mistura `a` com `b` na proporção `t` (0 = só `a`, 1 = só `b`). */
export function mix(a: string, b: string, t: number): string {
  const A = parseHex(a) ?? [0, 0, 0];
  const B = parseHex(b) ?? [0, 0, 0];
  return toHex(A.map((v, i) => v * (1 - t) + B[i] * t) as Rgb);
}

function luminance(hex: string): number {
  const weights = [0.2126, 0.7152, 0.0722];
  return (parseHex(hex) ?? [0, 0, 0]).reduce((sum, v, i) => {
    const c = v / 255;
    const linear = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    return sum + linear * weights[i];
  }, 0);
}

export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export interface BrandPalette {
  brand: string;
  hover: string;
  deep: string;
  soft: string;
  softStrong: string;
  fg: string;
  text: string;
  accent: string;
}

export function brandPalette(primary: string, accent?: string | null): BrandPalette {
  const brand = parseHex(primary) ? primary : '#820639';

  let text = brand;
  for (let i = 0; i < 24 && contrastRatio(text, WHITE) < 4.5; i++) {
    text = mix(text, BLACK, 0.08);
  }

  return {
    brand,
    hover: mix(brand, BLACK, 0.14),
    deep: mix(brand, BLACK, 0.5),
    soft: mix(brand, WHITE, 0.9),
    softStrong: mix(brand, WHITE, 0.78),
    fg: contrastRatio(brand, WHITE) >= contrastRatio(brand, INK) ? WHITE : INK,
    text,
    accent: accent && parseHex(accent) ? accent : '#d6a42e',
  };
}
