// @vitest-environment jsdom

import { Table, TableBody } from '@still-void/ui/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StomaSummaryRow } from '@/app/documentos/relatorio/[conditionId]/stoma-summary-row';
import type { AssessmentDto } from '@/lib/dto';

const base: AssessmentDto = {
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
  detScore: null,
  pushScore: null,
  notes: null,
  createdAt: '2026-11-29T10:00:00.000Z',
};

function renderRow(assessment: AssessmentDto) {
  return render(
    <Table>
      <TableBody>
        <StomaSummaryRow assessment={assessment} />
      </TableBody>
    </Table>,
  );
}

afterEach(cleanup);

describe('Feature: resumo da estomia em linha própria no relatório (#1058)', () => {
  it('Dado avaliação de estomia, Então o resumo ocupa a largura da tabela', () => {
    renderRow({
      ...base,
      stoma: { stomaEffluent: 'liquid', stomaOutputMl: 800 },
    });
    const summary = screen.getByText('Fezes líquidas, débito 800 ml/24 h');
    expect(summary.closest('td')).toHaveAttribute('colspan', '7');
    expect(summary).not.toHaveClass('font-bold');
  });

  it('Dado alto débito, Então o resumo sai em negrito (folha P&B)', () => {
    renderRow({
      ...base,
      stoma: { stomaEffluent: 'liquid', stomaOutputMl: 1500 },
    });
    expect(
      screen.getByText('Fezes líquidas, Alto débito: 1500 ml/24 h'),
    ).toHaveClass('font-bold');
  });

  it('Dado avaliação sem dado de estomia, Então não cria a linha', () => {
    renderRow(base);
    expect(screen.queryByRole('row')).toBeNull();
  });
});
