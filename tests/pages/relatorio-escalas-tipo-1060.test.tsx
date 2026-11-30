// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScalesTable } from '@/app/documentos/relatorio/[conditionId]/scales-table';
import type { AssessmentDto } from '@/lib/dto';

const both: AssessmentDto = {
  id: 'a1',
  conditionId: 'c1',
  lengthMm: null,
  widthMm: null,
  depthMm: null,
  areaMm2: null,
  tissueType: null,
  exudate: null,
  painScale: null,
  skinCondition: null,
  complications: null,
  complicationCodes: [],
  detScore: 4,
  pushScore: 9,
  braden: { items: {}, score: 11, risk: 'high' },
  notes: null,
  createdAt: '2026-11-29T10:00:00.000Z',
};

afterEach(cleanup);

describe('Feature: escore da tabela Escalas pelo tipo da condição (#1060)', () => {
  it('Dado estomia com PUSH e DET, Então mostra o DET', () => {
    render(<ScalesTable assessments={[both]} kind="stoma" />);
    expect(screen.getByText('DET 4')).toBeInTheDocument();
    expect(screen.queryByText('PUSH 9')).toBeNull();
  });

  it('Dado ferida com PUSH e DET, Então mostra o PUSH', () => {
    render(<ScalesTable assessments={[both]} kind="wound" />);
    expect(screen.getByText('PUSH 9')).toBeInTheDocument();
    expect(screen.queryByText('DET 4')).toBeNull();
  });

  it('Dado estomia sem DET, Então não mostra o PUSH no lugar', () => {
    render(
      <ScalesTable assessments={[{ ...both, detScore: null }]} kind="stoma" />,
    );
    expect(screen.queryByText('PUSH 9')).toBeNull();
  });

  it('Dado ferida sem PUSH, Então não mostra o DET no lugar', () => {
    render(
      <ScalesTable assessments={[{ ...both, pushScore: null }]} kind="wound" />,
    );
    expect(screen.queryByText('DET 4')).toBeNull();
  });
});
