'use client';

import { useEffect, useRef } from 'react';

/** Resultado que toma o lugar do formulário: recebe o foco, para o leitor de tela anunciar. */
export function FocusedMessage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} role="status" className="text-sm outline-none">
      <p className="font-medium">{title}</p>
      <p className="mt-1">{children}</p>
    </div>
  );
}
