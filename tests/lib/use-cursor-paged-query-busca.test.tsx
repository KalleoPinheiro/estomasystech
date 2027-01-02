// @vitest-environment jsdom

import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCursorPagedQuery } from '@/lib/use-cursor-paged-query';

interface Row {
  id: string;
}

const page = (id: string, nextCursor: string | null = null) => ({
  ok: true,
  status: 200,
  json: async () => ({
    success: true,
    data: [{ id }],
    error: null,
    meta: { nextCursor },
  }),
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Feature: lista paginada com o termo no corpo (DEV-269)', () => {
  it('Dado um termo, Quando busca e carrega mais, Então as duas páginas são POST sem o termo na URL', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page('a', 'c1'))
      .mockResolvedValueOnce(page('b'));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() =>
      useCursorPagedQuery<Row>('/api/x/search', 10, undefined, 'Zuleica'),
    );
    await waitFor(() => expect(result.current.items).toEqual([{ id: 'a' }]));

    act(() => result.current.loadMore());
    await waitFor(() =>
      expect(result.current.items).toEqual([{ id: 'a' }, { id: 'b' }]),
    );

    expect(
      fetchMock.mock.calls.map(([url, init]) => [
        url,
        init.method,
        JSON.parse(init.body),
      ]),
    ).toEqual([
      ['/api/x/search', 'POST', { search: 'Zuleica', limit: 10 }],
      ['/api/x/search', 'POST', { search: 'Zuleica', limit: 10, cursor: 'c1' }],
    ]);
    expect(result.current.hasMore).toBe(false);
  });

  it('Dado outro termo no mesmo caminho, Quando muda, Então a lista é buscada de novo', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(page('a'))
      .mockResolvedValueOnce(page('b'));
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(
      ({ term }) =>
        useCursorPagedQuery<Row>('/api/x/search', 10, undefined, term),
      { initialProps: { term: 'Ana' } },
    );
    await waitFor(() => expect(result.current.items).toEqual([{ id: 'a' }]));

    rerender({ term: 'Bia' });

    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.items).toEqual([{ id: 'b' }]));
  });
});
