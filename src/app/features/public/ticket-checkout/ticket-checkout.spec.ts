import { applyMask } from './ticket-checkout';

describe('applyMask (pré-preenchimento do checkout)', () => {
  it('formata o CPF que o backend devolve só com dígitos', () => {
    expect(applyMask('86190806015', '###.###.###-##')).toBe('861.908.060-15');
  });

  it('mantém o CPF que já vem formatado', () => {
    expect(applyMask('861.908.060-15', '###.###.###-##')).toBe('861.908.060-15');
  });

  it('formata o telefone celular', () => {
    expect(applyMask('51985313285', '(##) #####-####')).toBe('(51) 98531-3285');
  });

  it('não inventa formato quando o número de dígitos não bate', () => {
    expect(applyMask('5133334444', '(##) #####-####')).toBe('5133334444');
    expect(applyMask(null, '###.###.###-##')).toBe('');
  });
});
