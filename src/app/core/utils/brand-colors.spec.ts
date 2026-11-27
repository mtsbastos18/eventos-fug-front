import { brandPalette, contrastRatio } from './brand-colors';

describe('brandPalette', () => {
  it('usa texto branco sobre marca escura', () => {
    expect(brandPalette('#1c0783').fg).toBe('#ffffff');
  });

  it('usa texto escuro sobre marca clara, onde branco não seria legível', () => {
    expect(brandPalette('#f0b429').fg).toBe('#18181b');
  });

  it('escurece a cor de links até ficar legível sobre branco', () => {
    const { text } = brandPalette('#f0b429');
    expect(contrastRatio(text, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('mantém a própria marca como cor de link quando ela já é legível', () => {
    expect(brandPalette('#820639').text).toBe('#820639');
  });

  it('cai na cor padrão da plataforma quando a cor é inválida', () => {
    expect(brandPalette('azul').brand).toBe('#820639');
  });
});
