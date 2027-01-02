'use client';

import { Button } from '@still-void/ui/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  FIRST_STEPS_HIDDEN_COOKIE,
  isRememberedOnDevice,
  rememberOnDevice,
} from '@/lib/practice-cookies';

const noUpdates = () => () => undefined;

/**
 * Traz de volta os primeiros passos que ela ocultou neste aparelho (DEV-273).
 * Só existe enquanto estão ocultos, no fim do índice: aparece depois da
 * hidratação sem empurrar nada.
 */
export function FirstStepsReturn() {
  const hidden = useSyncExternalStore(
    noUpdates,
    () => isRememberedOnDevice(FIRST_STEPS_HIDDEN_COOKIE),
    () => false,
  );
  const router = useRouter();
  const [restored, setRestored] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (restored) link.current?.focus();
  }, [restored]);

  if (restored) {
    return (
      <p className="text-ink-3 text-sm">
        <span role="status">
          Pronto. O que ainda falta configurar volta a aparecer na tela Hoje.
        </span>{' '}
        <Link
          ref={link}
          href="/"
          className="inline-flex min-h-11 items-center font-medium text-accent-ink hover:underline"
        >
          Ir para Hoje
        </Link>
      </p>
    );
  }
  if (!hidden) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="self-start"
      onClick={() => {
        rememberOnDevice(FIRST_STEPS_HIDDEN_COOKIE, null);
        setRestored(true);
        // Sem isto, o «Voltar» do navegador traria a Hoje guardada, sem o cartão.
        router.refresh();
      }}
    >
      Mostrar os primeiros passos na tela Hoje
    </Button>
  );
}
