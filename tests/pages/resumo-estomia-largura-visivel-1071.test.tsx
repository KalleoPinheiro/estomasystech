// @vitest-environment jsdom

import { Table, TableBody } from '@still-void/ui/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { StomaSummaryRow } from '@/app/documentos/relatorio/[conditionId]/stoma-summary-row';
import {
  TABLE_VISIBLE_WIDTH_CONTAINER,
  TableVisibleWidth,
} from '@/components/table-visible-width';
import type { AssessmentDto } from '@/lib/dto';

const assessment = {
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
  stoma: { stomaEffluent: 'liquid', stomaOutputMl: 1500 },
} as AssessmentDto;

afterEach(cleanup);

describe('Feature: resumo da estomia cabe na parte visível da tabela que rola (#1071)', () => {
  it('Dado o resumo no relatório, Então fica preso à esquerda e quebra na largura do contêiner', () => {
    render(
      <Table containerClassName={TABLE_VISIBLE_WIDTH_CONTAINER}>
        <TableBody>
          <StomaSummaryRow assessment={assessment} />
        </TableBody>
      </Table>,
    );
    const wrapper = screen
      .getByText('Fezes líquidas, Alto débito: 1500 ml/24 h')
      .closest('[data-visible-width]');
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveClass(
      'sticky',
      'left-3',
      'max-w-[calc(100cqw-1.5rem)]',
      'whitespace-normal',
    );
    expect(wrapper?.closest('.sv-table-container')).toHaveClass('@container');
  });

  it('Dado conteúdo qualquer, Então TableVisibleWidth só embrulha, sem mudar o texto', () => {
    render(<TableVisibleWidth>texto longo</TableVisibleWidth>);
    expect(screen.getByText('texto longo')).toHaveAttribute(
      'data-visible-width',
    );
  });
});
