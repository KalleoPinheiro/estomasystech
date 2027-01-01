'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiFetch } from './client';
import { usePrefetched } from './prefetched-queries';

export interface ApiQueryResult<T> {
  data: T | null;
  error: string | null;
  /** Status HTTP do erro, quando houve resposta (ex.: 404 vira mensagem própria na tela). */
  errorStatus: number | null;
  isLoading: boolean;
  refresh: () => void;
}

interface SettledQuery<T> {
  /** URL a que o resultado pertence: dado de outra URL nunca é devolvido (#578). */
  url: string;
  /** `url:version` da requisição resolvida (sucesso ou erro). */
  key: string;
  data: T | null;
  error: string | null;
  errorStatus: number | null;
}

/**
 * A falha de outra URL descarta o dado anterior: a tela não pode seguir
 * desenhando um recorte que não é mais o pedido. Falha ao refazer a mesma URL
 * mantém o último dado dela (o chamador decide o que mostrar).
 */
function failedQuery<T>(
  previous: SettledQuery<T> | null,
  url: string,
  key: string,
  err: unknown,
): SettledQuery<T> {
  return {
    url,
    key,
    data: previous?.url === url ? previous.data : null,
    error: err instanceof Error ? err.message : 'Erro ao carregar dados',
    errorStatus: err instanceof ApiError ? err.status : null,
  };
}

/** Identidade da consulta, só em memória: o mesmo caminho com outro corpo é outra. */
function queryKey(path: string | null, body: string | undefined) {
  return path !== null && body !== undefined ? `${path}#${body}` : path;
}

function readQuery<T>(path: string, body: string | undefined): Promise<T> {
  return body === undefined
    ? apiFetch<T>(path)
    : apiFetch<T>(path, { method: 'POST', body });
}

/**
 * Leitura de `path`. Com `body`, a leitura é um POST: dado pessoal (ex.: o nome
 * buscado) vai no corpo, não na URL, que entra no log de acesso.
 */
export function useApiQuery<T>(
  path: string | null,
  body?: string,
): ApiQueryResult<T> {
  const url = queryKey(path, body);
  const prefetched = usePrefetched<T>(url);
  const [settled, setSettled] = useState<SettledQuery<T> | null>(() =>
    url !== null && prefetched !== undefined
      ? {
          url,
          key: `${url}:0`,
          data: prefetched,
          error: null,
          errorStatus: null,
        }
      : null,
  );
  const [version, setVersion] = useState(0);
  // Chave já resolvida pelo servidor: a primeira montagem não repete a busca.
  const prefetchedKey = useRef(
    url !== null && prefetched !== undefined ? `${url}:0` : null,
  );
  // Enquanto a chave atual (`url:version`) não coincidir com a da última
  // requisição resolvida, a requisição está pendente — deriva `isLoading` sem
  // precisar de um `setState` síncrono no corpo do efeito (proibido por
  // `react-hooks/set-state-in-effect`).
  const requestKey = `${url ?? ''}:${version}`;
  const isLoading = url != null && settled?.key !== requestKey;

  useEffect(() => {
    if (url == null || path == null) {
      return;
    }
    if (prefetchedKey.current === requestKey) {
      return;
    }
    prefetchedKey.current = null;
    let cancelled = false;
    readQuery<T>(path, body)
      .then((result) => {
        if (!cancelled) {
          setSettled({
            url,
            key: requestKey,
            data: result,
            error: null,
            errorStatus: null,
          });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSettled((previous) => failedQuery(previous, url, requestKey, err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url, path, body, requestKey]);

  const refresh = useCallback(() => setVersion((current) => current + 1), []);

  // Só vale o resultado da URL corrente; ao trocar de URL, o anterior some.
  const current = url != null && settled?.url === url ? settled : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    errorStatus: current?.errorStatus ?? null,
    isLoading,
    refresh,
  };
}
