import {
  type DressingItemRole,
  LASER_REGIONS,
  type LaserRegionKey,
} from '@/domain/clinical/dressing-record';
import type { SupplyCategory } from '@/domain/inventory/supply';
import type { DressingRecordBody } from '@/lib/patient-record-schemas';

/**
 * Estado do formulário do curativo em etapas (#963, T4b) e a conversão para o
 * corpo da ação. Tudo é texto na tela; aqui o vazio vira `null` e o número
 * digitado vira número, para a regra do domínio validar (PRO-RN-42 a 44).
 */

export const DRESSING_TEXT_FIELDS = [
  { key: 'removal', label: 'Remoção do curativo anterior' },
  { key: 'cleansingMethod', label: 'Limpeza: técnica' },
  { key: 'cleansingSolution', label: 'Limpeza: solução' },
  { key: 'debridementType', label: 'Desbridamento: tipo' },
  { key: 'debridementResult', label: 'Desbridamento: resultado' },
  { key: 'adjuvantTherapy', label: 'Terapia adjuvante' },
  { key: 'periwoundProtection', label: 'Proteção perilesional' },
  { key: 'primaryCover', label: 'Cobertura primária' },
  { key: 'secondaryCover', label: 'Cobertura secundária' },
  { key: 'fixation', label: 'Fixação' },
  { key: 'guidance', label: 'Orientações ao paciente' },
] as const;

export type DressingTextKey = (typeof DRESSING_TEXT_FIELDS)[number]['key'];

export interface LaserRegionForm {
  wavelengthNm: string;
  joulesPerPoint: string;
  points: string;
}

export interface DressingItemForm {
  role: DressingItemRole;
  supplyId: string;
  quantity: string;
}

export interface DressingForm {
  appointmentId: string;
  conditionId: string;
  texts: Record<DressingTextKey, string>;
  painBefore: string;
  painAfter: string;
  nextChangeOn: string;
  laser: Record<LaserRegionKey, LaserRegionForm>;
  pdt: boolean;
  ilib: boolean;
  items: DressingItemForm[];
}

const emptyRegion = (): LaserRegionForm => ({
  wavelengthNm: '',
  joulesPerPoint: '',
  points: '',
});

export function emptyDressingForm(appointmentId = ''): DressingForm {
  return {
    appointmentId,
    conditionId: '',
    texts: Object.fromEntries(
      DRESSING_TEXT_FIELDS.map((field) => [field.key, '']),
    ) as Record<DressingTextKey, string>,
    painBefore: '',
    painAfter: '',
    nextChangeOn: '',
    laser: Object.fromEntries(
      LASER_REGIONS.map((region) => [region, emptyRegion()]),
    ) as Record<LaserRegionKey, LaserRegionForm>,
    pdt: false,
    ilib: false,
    items: [],
  };
}

const text = (value: string): string | null => value.trim() || null;
const numberOrNull = (value: string): number | null =>
  value.trim() === '' ? null : Number(value.replace(',', '.'));

const regionBody = (region: LaserRegionForm) => ({
  wavelengthNm: numberOrNull(region.wavelengthNm),
  joulesPerPoint: numberOrNull(region.joulesPerPoint),
  points: numberOrNull(region.points),
});

/** Corpo da ação `addDressingRecord`: itens sem insumo escolhido ficam de fora. */
export function toDressingBody(form: DressingForm): DressingRecordBody {
  const texts = Object.fromEntries(
    DRESSING_TEXT_FIELDS.map(({ key }) => [key, text(form.texts[key])]),
  ) as Record<DressingTextKey, string | null>;
  return {
    ...texts,
    appointmentId: form.appointmentId,
    conditionId: form.conditionId || null,
    primaryCover: form.texts.primaryCover.trim(),
    painBefore: numberOrNull(form.painBefore),
    painAfter: numberOrNull(form.painAfter),
    nextChangeOn: form.nextChangeOn,
    laser: {
      bed: regionBody(form.laser.bed),
      edge: regionBody(form.laser.edge),
      periwound: regionBody(form.laser.periwound),
      pdt: form.pdt,
      ilib: form.ilib,
    },
    items: form.items
      .filter((item) => item.supplyId !== '')
      .map((item) => ({
        role: item.role,
        supplyId: item.supplyId,
        quantity: Number(item.quantity),
      })),
  };
}

/** Há algo digitado além da consulta escolhida: trocar de aba pede confirmação. */
export function isDressingFormDirty(form: DressingForm): boolean {
  const empty = emptyDressingForm(form.appointmentId);
  return JSON.stringify(form) !== JSON.stringify(empty);
}

/** Categoria do insumo que cada etapa costuma usar (D2): aparece primeiro na lista. */
const CATEGORY_OF_ROLE: Record<DressingItemRole, SupplyCategory> = {
  solucao: 'solucao',
  protecao: 'protecao',
  cobertura_primaria: 'cobertura',
  cobertura_secundaria: 'cobertura',
  fixacao: 'outro',
};

export interface SupplyOption {
  id: string;
  name: string;
  category: SupplyCategory | null;
}

/** Insumos da etapa primeiro, depois os demais, cada grupo em ordem alfabética. */
export function suppliesForRole<T extends SupplyOption>(
  supplies: readonly T[],
  role: DressingItemRole,
): T[] {
  const wanted = CATEGORY_OF_ROLE[role];
  const rank = (supply: T) => (supply.category === wanted ? 0 : 1);
  return [...supplies].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'pt-BR'),
  );
}
