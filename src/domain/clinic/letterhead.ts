import { ValidationError } from '../shared/errors';

/**
 * Timbre dos documentos (#965): cor de destaque e texto do rodapé, escolhidos
 * pelo Admin de Empresa. Os dois são opcionais: sem eles o documento sai como
 * sempre saiu (preto no branco, sem rodapé extra). As fontes continuam as do
 * sistema: fonte da marca só entra com licença comercial, e arquivo da marca
 * nunca vai para o repositório.
 */
export interface Letterhead {
  /** Cor no formato `#rrggbb` (minúsculas) ou `null`. */
  color: string | null;
  /** Contatos, COREN, CNPJ ou CPF, em até {@link LETTERHEAD_FOOTER_MAX} caracteres. */
  footer: string | null;
}

export const LETTERHEAD_FOOTER_MAX = 300;
export const LETTERHEAD_COLOR_INVALID_MESSAGE =
  'Cor do timbre inválida (use o formato #RRGGBB)';
export const LETTERHEAD_FOOTER_TOO_LONG_MESSAGE = `Rodapé do timbre com mais de ${LETTERHEAD_FOOTER_MAX} caracteres`;

const HEX_COLOR = /^#[0-9a-f]{6}$/;

export const EMPTY_LETTERHEAD: Letterhead = { color: null, footer: null };

const blankToNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
};

function parseColor(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new ValidationError(LETTERHEAD_COLOR_INVALID_MESSAGE);
  }
  const color = blankToNull(value)?.toLowerCase() ?? null;
  if (color !== null && !HEX_COLOR.test(color)) {
    throw new ValidationError(LETTERHEAD_COLOR_INVALID_MESSAGE);
  }
  return color;
}

function parseFooter(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    throw new ValidationError('Rodapé do timbre inválido');
  }
  const footer = blankToNull(value);
  if (footer !== null && footer.length > LETTERHEAD_FOOTER_MAX) {
    throw new ValidationError(LETTERHEAD_FOOTER_TOO_LONG_MESSAGE);
  }
  return footer;
}

/** Entrada do Admin: vazio limpa o campo; cor fora do formato ou rodapé longo é recusado. */
export function parseLetterhead(input: {
  color?: unknown;
  footer?: unknown;
}): Letterhead {
  return { color: parseColor(input.color), footer: parseFooter(input.footer) };
}

/** Valor gravado fora do formato (dado manual) vira "sem timbre", nunca quebra o documento. */
export function letterheadFromStored(
  color: string | null | undefined,
  footer: string | null | undefined,
): Letterhead {
  const storedColor = color?.toLowerCase() ?? null;
  return {
    color:
      storedColor !== null && HEX_COLOR.test(storedColor) ? storedColor : null,
    footer: footer ? blankToNull(footer) : null,
  };
}
