import { ValidationError } from '../shared/errors';

/** Tamanho máximo dos cuidados para paciente e família (PRO-RN-55). */
export const FAMILY_CARE_MAX = 2000;

/** Texto livre opcional: apara, vazio vira nulo e recusa acima do limite. */
export function normalizeFamilyCare(
  value: string | null | undefined,
): string | null {
  const text = value?.trim() ?? '';
  if (text.length > FAMILY_CARE_MAX) {
    throw new ValidationError(
      `Cuidados para paciente e família devem ter no máximo ${FAMILY_CARE_MAX} caracteres`,
    );
  }
  return text.length > 0 ? text : null;
}
