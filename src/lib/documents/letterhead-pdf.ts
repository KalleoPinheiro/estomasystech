import { type Color, rgb } from 'pdf-lib';
import type { DocumentLetterhead } from '@/domain/clinical/nursing-prescription';
import type { ClinicInfoDto } from '@/lib/dto';

/**
 * Timbre da clínica (#965, ACE-RN-76) nos PDFs gerados no servidor (#1077): a
 * mesma cor nas bordas e o mesmo rodapé dos documentos HTML. Sem cor nem
 * rodapé, o campo não existe, e o PDF sai como antes.
 */

export type { DocumentLetterhead };

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/**
 * Timbre a levar no documento. Devolve `{}` sem timbre: o conteúdo congelado
 * do receituário (ADR-116) fica igual ao de antes e não ganha número novo.
 */
export function letterheadOf(clinic: ClinicInfoDto): {
  letterhead?: DocumentLetterhead;
} {
  const color = clinic.letterheadColor ?? null;
  const footer = clinic.letterheadFooter ?? null;
  if (color === null && footer === null) return {};
  return { letterhead: { color, footer } };
}

/** Cor `#rrggbb` para o PDF; fora do formato vale "sem cor", nunca quebra. */
export function accentColor(
  letterhead: DocumentLetterhead | null | undefined,
): Color | undefined {
  const match = letterhead?.color ? HEX_COLOR.exec(letterhead.color) : null;
  if (!match) return undefined;
  const [red, green, blue] = match
    .slice(1)
    .map((part) => Number.parseInt(part, 16) / 255);
  return rgb(red as number, green as number, blue as number);
}
