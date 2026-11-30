// @vitest-environment jsdom

import { ToastProvider } from '@still-void/ui/react/client';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SupplyForm } from '@/app/(staff)/materiais/supply-form';
import { SUPPLY_EDIT_CONFLICT_MESSAGE } from '@/domain/inventory/supply';
import type { SupplyDto } from '@/lib/dto';

const mocks = vi.hoisted(() => ({
  createSupply: vi.fn(),
  updateSupply: vi.fn(),
}));
vi.mock('@/app/(staff)/materiais/supply-actions', () => mocks);

const existing: SupplyDto = {
  id: 's-1',
  name: 'Alginato',
  unit: 'un',
  minQty: 0,
  priceCents: 2000,
  category: null,
  stockQty: 0,
  isLowStock: false,
  isOutOfStock: true,
  active: true,
  version: 3,
};

const renderForm = (initial: SupplyDto) =>
  render(
    <ToastProvider>
      <SupplyForm initial={initial} onSaved={vi.fn()} />
    </ToastProvider>,
  );

afterEach(() => {
  cleanup();
  mocks.updateSupply.mockReset();
});

describe('Feature: formulário do insumo envia a versão aberta (#1016)', () => {
  it('Dado insumo na versão 3, Quando salva, Então envia expectedVersion 3', async () => {
    mocks.updateSupply.mockResolvedValue({
      success: true,
      data: {},
      error: null,
    });
    renderForm(existing);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() =>
      expect(mocks.updateSupply).toHaveBeenCalledWith(
        expect.objectContaining({ id: 's-1', expectedVersion: 3 }),
      ),
    );
  });

  it('Dado DTO sem versão, Quando salva, Então não envia expectedVersion', async () => {
    mocks.updateSupply.mockResolvedValue({
      success: true,
      data: {},
      error: null,
    });
    const { version: _version, ...semVersao } = existing;
    renderForm(semVersao);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mocks.updateSupply).toHaveBeenCalled());
    expect(mocks.updateSupply.mock.calls[0][0]).not.toHaveProperty(
      'expectedVersion',
    );
  });

  it('Dado outra edição no meio, Quando salva, Então mostra o aviso de conflito', async () => {
    mocks.updateSupply.mockResolvedValue({
      success: false,
      data: null,
      error: SUPPLY_EDIT_CONFLICT_MESSAGE,
    });
    renderForm(existing);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText(SUPPLY_EDIT_CONFLICT_MESSAGE)).toBeTruthy();
  });
});
