import { describe, expect, it } from 'vitest';
import {
  emptyDressingForm,
  isDressingFormDirty,
  suppliesForRole,
  toDressingBody,
} from '@/lib/dressing-form';

const filledForm = () => {
  const form = emptyDressingForm('consulta-1');
  return {
    ...form,
    conditionId: 'ferida-1',
    texts: {
      ...form.texts,
      primaryCover: '  Alginato de cálcio  ',
      removal: 'Soro morno',
      guidance: '   ',
    },
    painBefore: '6',
    painAfter: '',
    nextChangeOn: '2026-12-02',
    laser: {
      ...form.laser,
      bed: { wavelengthNm: '660', joulesPerPoint: '1,5', points: '6' },
    },
    pdt: true,
    items: [
      { role: 'cobertura_primaria' as const, supplyId: 'ins-1', quantity: '2' },
      { role: 'solucao' as const, supplyId: '', quantity: '1' },
    ],
  };
};

describe('Feature: formulário do curativo em etapas (#963, T4b)', () => {
  it('Dado o formulário vazio, Quando abre, Então vem com a consulta sugerida e sem nada digitado', () => {
    const form = emptyDressingForm('consulta-1');

    expect(form.appointmentId).toBe('consulta-1');
    expect(form.texts.primaryCover).toBe('');
    expect(form.laser.bed).toEqual({
      wavelengthNm: '',
      joulesPerPoint: '',
      points: '',
    });
    expect(form.items).toEqual([]);
    expect(emptyDressingForm().appointmentId).toBe('');
  });

  it('Dado o formulário preenchido, Quando vira o corpo da ação, Então o vazio vira null, a vírgula vira ponto e o insumo sem escolha sai', () => {
    const body = toDressingBody(filledForm());

    expect(body).toMatchObject({
      appointmentId: 'consulta-1',
      conditionId: 'ferida-1',
      primaryCover: 'Alginato de cálcio',
      removal: 'Soro morno',
      guidance: null,
      cleansingMethod: null,
      painBefore: 6,
      painAfter: null,
      nextChangeOn: '2026-12-02',
      laser: {
        bed: { wavelengthNm: 660, joulesPerPoint: 1.5, points: 6 },
        edge: { wavelengthNm: null, joulesPerPoint: null, points: null },
        periwound: { wavelengthNm: null, joulesPerPoint: null, points: null },
        pdt: true,
        ilib: false,
      },
      items: [{ role: 'cobertura_primaria', supplyId: 'ins-1', quantity: 2 }],
    });
  });

  it('Dado nenhuma ferida escolhida, Quando vira o corpo, Então o curativo vai sem vínculo', () => {
    expect(toDressingBody(emptyDressingForm('c')).conditionId).toBeNull();
  });

  it('Dado só a consulta escolhida, Quando confere se há algo digitado, Então não pede confirmação; com texto, pede', () => {
    const form = emptyDressingForm('consulta-1');

    expect(isDressingFormDirty({ ...form, appointmentId: 'outra' })).toBe(
      false,
    );
    expect(
      isDressingFormDirty({
        ...form,
        texts: { ...form.texts, fixation: 'Atadura' },
      }),
    ).toBe(true);
  });

  it('Dado insumos de várias categorias, Quando escolhe a etapa, Então os da categoria da etapa vêm primeiro, cada grupo em ordem alfabética', () => {
    const supplies = [
      { id: '1', name: 'Soro', category: 'solucao' as const },
      { id: '2', name: 'Hidrofibra', category: 'cobertura' as const },
      { id: '3', name: 'Atadura', category: null },
      { id: '4', name: 'Espuma', category: 'cobertura' as const },
      { id: '5', name: 'Película', category: 'protecao' as const },
      { id: '6', name: 'Fita', category: 'outro' as const },
    ];
    const names = (role: Parameters<typeof suppliesForRole>[1]) =>
      suppliesForRole(supplies, role).map((s) => s.name);

    expect(names('cobertura_primaria')).toEqual([
      'Espuma',
      'Hidrofibra',
      'Atadura',
      'Fita',
      'Película',
      'Soro',
    ]);
    expect(names('cobertura_secundaria').slice(0, 2)).toEqual([
      'Espuma',
      'Hidrofibra',
    ]);
    expect(names('solucao')[0]).toBe('Soro');
    expect(names('protecao')[0]).toBe('Película');
    expect(names('fixacao')[0]).toBe('Fita');
    expect(supplies[0]?.name).toBe('Soro');
  });
});
