'use client';

import { Button, Card, Icon } from '@still-void/ui/react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  deviceCookie,
  FIRST_STEPS_HIDDEN_COOKIE,
  WAS_SOLO_COOKIE,
} from '@/lib/practice-cookies';
import type { FirstSteps } from '@/lib/server/data/first-steps';

const STEPS: readonly {
  key: keyof FirstSteps;
  href: string;
  label: string;
  hint: string;
}[] = [
  {
    key: 'schedule',
    href: '/configuracoes/horarios',
    label: 'Conferir seus horários',
    hint: 'A agenda começa de segunda a sexta, das 8h às 18h. Salve para confirmar.',
  },
  {
    key: 'procedures',
    href: '/procedimentos',
    label: 'Cadastrar procedimentos e preços',
    hint: 'Nome, duração e valor passam a vir preenchidos no agendamento.',
  },
  {
    key: 'email',
    href: '/configuracoes/email',
    label: 'Ligar o e-mail (opcional)',
    hint: 'Para convites e avisos saírem sozinhos.',
  },
];

function remember(name: string, value: string | null) {
  // biome-ignore lint/suspicious/noDocumentCookie: a Cookie Store API ainda falta em navegadores que a equipe usa
  document.cookie = deviceCookie(name, value);
}

/** Guarda neste aparelho que ela atende sozinha, para avisar quando a equipe crescer. */
export function RememberSolo({ professionalId }: { professionalId: string }) {
  useEffect(() => remember(WAS_SOLO_COOKIE, professionalId), [professionalId]);
  return null;
}

/** O menu curto deu lugar ao completo: diz por quê, uma vez por aparelho. */
export function TeamGrewNotice() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <Card as="section" aria-labelledby="equipe-cresceu" className="mb-6 p-5">
      <h2 id="equipe-cresceu" className="font-semibold text-lg">
        Sua equipe cresceu
      </h2>
      <p className="mt-1 text-ink-3 text-sm">
        O menu completo voltou, com Profissionais e Parceiros à vista. A tela
        Recebimentos agora se chama Repasses e mostra a parte de cada
        profissional.
      </p>
      <Button
        type="button"
        size="sm"
        className="mt-3"
        onClick={() => {
          remember(WAS_SOLO_COOKIE, null);
          setDismissed(true);
        }}
      >
        Entendi
      </Button>
    </Card>
  );
}

/** Primeiros passos (DEV-273): cada item se marca sozinho e nada trava o atendimento. */
export function FirstStepsCard({
  steps,
  professionalId,
}: {
  steps: FirstSteps;
  professionalId: string;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const left = STEPS.filter((step) => !steps[step.key]).length;
  return (
    <Card as="section" aria-labelledby="primeiros-passos" className="mb-6 p-5">
      <h2 id="primeiros-passos" className="font-semibold text-lg">
        Para deixar do seu jeito
      </h2>
      <p className="mt-1 text-ink-3 text-sm">
        {left === 1 ? 'Falta 1 item' : `Faltam ${left} itens`}. Você já pode
        atender enquanto isso.
      </p>
      <ul className="mt-2 divide-y divide-border">
        {STEPS.map((step) => (
          <li key={step.key} className="py-2">
            {steps[step.key] ? (
              <p className="flex min-h-11 items-center gap-2 text-ink-3 text-sm">
                <Icon name="check-circle" /> {step.label}
                <span className="sr-only">: pronto</span>
              </p>
            ) : (
              <>
                <Link
                  href={step.href}
                  className="inline-flex min-h-11 items-center gap-1 font-medium text-accent-ink hover:underline"
                >
                  {step.label} <Icon name="chevron-right" />
                </Link>
                <p className="text-ink-3 text-sm">{step.hint}</p>
              </>
            )}
          </li>
        ))}
      </ul>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="mt-2"
        onClick={() => {
          remember(FIRST_STEPS_HIDDEN_COOKIE, professionalId);
          setHidden(true);
        }}
      >
        Ocultar neste aparelho
      </Button>
    </Card>
  );
}
