'use client';

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@still-void/ui/react/client';
import { useEffect, useState } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Diálogo modal sobre o `Dialog` do Still Void (Radix por baixo), que assume o
 * focus trap, o Escape e a dismissão por clique fora — tudo que antes era feito
 * à mão aqui.
 *
 * Um ajuste que a lib não cobre no padrão de uso do app:
 *
 * - O foco volta ao gatilho por um efeito próprio. A Radix restaura o foco na
 *   transição `open → false`, e os call sites daqui desmontam o `<Modal>` direto
 *   (o pai zera o estado), então essa transição nunca acontece.
 *
 * `aria-modal="true"` e a ausência de sombra (`shadow-none`) já são nativos do
 * `DialogContent` a partir da `3.1.0` (as antigas lacunas `dialog-aria-modal` e
 * `dialog-shadow` foram fechadas — ver `docs/still-void-gaps.md`); mantidos
 * aqui explícitos porque `tests/components/modal.test.tsx` já os asserte como
 * contrato do app.
 *
 * O botão de fechar volta a ser o nativo do pacote: a partir da `3.2.0`,
 * `DialogContent` aceita `closeLabel`, que define o nome acessível do botão
 * embutido (antes fixo em `"Close dialog"`, em inglês). `closeLabel="Fechar"`
 * fecha essa lacuna de acessibilidade pt-BR sem precisar de um botão próprio.
 *
 * Esse botão fica em `position: absolute` no canto superior direito, fora do
 * fluxo: o cabeçalho reserva a faixa dele à direita para um título longo
 * quebrar a linha em vez de passar por baixo do X (#1092).
 *
 * `grid-cols-1` (coluna `minmax(0, 1fr)`): o `DialogContent` é um grid, e a
 * coluna automática crescia até o maior texto sem quebra, com a janela mais
 * larga que o celular (DEV-275).
 */
export function Modal({ title, onClose, children }: ModalProps) {
  const [previouslyFocused] = useState<HTMLElement | null>(() =>
    typeof document === 'undefined'
      ? null
      : (document.activeElement as HTMLElement | null),
  );

  useEffect(() => {
    return () => {
      previouslyFocused?.focus();
    };
  }, [previouslyFocused]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent
        aria-modal="true"
        closeLabel="Fechar"
        className="max-h-[90vh] grid-cols-1 overflow-y-auto shadow-none"
      >
        {/* `pr-8` reserva a faixa do botão Fechar, que o pacote posiciona em
            absoluto no canto (#1092); o título quebra a linha antes dele. */}
        <div className="pr-8">
          <DialogTitle className="sv-display break-words font-semibold text-lg">
            {title}
          </DialogTitle>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
