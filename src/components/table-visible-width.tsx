import type { ReactNode } from 'react';

/**
 * Conteúdo de uma célula de largura total (colSpan) que cabe na parte VISÍVEL
 * da tabela quando ela rola para o lado (#1071): fica preso à esquerda e quebra
 * na largura do contêiner, não na da tabela. A tabela precisa de
 * `containerClassName={TABLE_VISIBLE_WIDTH_CONTAINER}` para `cqw` medir o
 * contêiner que rola. Sem rolagem (1280, impressão), nada muda.
 */
export const TABLE_VISIBLE_WIDTH_CONTAINER = '@container';

export function TableVisibleWidth({ children }: { children: ReactNode }) {
  return (
    <div
      data-visible-width=""
      className="sticky left-3 max-w-[calc(100cqw-1.5rem)] whitespace-normal break-words"
    >
      {children}
    </div>
  );
}
