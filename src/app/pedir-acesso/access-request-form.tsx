'use client';

import { Button, Input, NativeSelect } from '@still-void/ui/react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/feedback';
import { FocusedMessage } from '@/components/focused-message';
import { SafeForm } from '@/components/safe-form';
import { apiFetch } from '@/lib/client';

const EMPTY = {
  fullName: '',
  email: '',
  corenState: '',
  corenNumber: '',
  website: '',
};

/** Ilha cliente: só o formulário. A mensagem final é a mesma em todo caso. */
export function AccessRequestForm({ states }: { states: readonly string[] }) {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const field = (name: keyof typeof EMPTY) => ({
    name,
    value: values[name],
    onChange: (
      event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
    ) => setValues((prev) => ({ ...prev, [name]: event.target.value })),
  });

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiFetch<{ notice?: string }>(
        '/api/auth/access-request',
        { method: 'POST', body: JSON.stringify(values) },
      );
      setNotice(result.notice ?? null);
      setSent(!result.notice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar o pedido');
    } finally {
      setSubmitting(false);
    }
  };

  if (notice) {
    return (
      <FocusedMessage title="O seu pedido não foi enviado">
        {notice}
      </FocusedMessage>
    );
  }

  if (sent) {
    return (
      <FocusedMessage title="Confira o seu e-mail">
        O link para confirmar o pedido chega em alguns minutos. Se não chegar,
        olhe a caixa de spam ou tente de novo amanhã. Se você já confirmou um
        pedido, é só esperar a nossa resposta.
      </FocusedMessage>
    );
  }

  return (
    <SafeForm onSubmit={handleSubmit}>
      {error && <ErrorAlert message={error} />}
      <label className="block font-medium text-sm">
        Nome completo
        <Input
          required
          autoComplete="name"
          maxLength={200}
          className="mt-1"
          {...field('fullName')}
        />
      </label>
      <label className="mt-3 block font-medium text-sm">
        E-mail
        <Input
          required
          type="email"
          autoComplete="email"
          maxLength={200}
          placeholder="seu@email.com"
          className="mt-1"
          {...field('email')}
        />
      </label>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-3">
        <label className="font-medium text-sm">
          Número do COREN
          <Input
            required
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            className="mt-1"
            {...field('corenNumber')}
          />
        </label>
        <label className="font-medium text-sm">
          Estado
          <NativeSelect required className="mt-1" {...field('corenState')}>
            <option value="" disabled>
              UF
            </option>
            {states.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div hidden>
        <label>
          Não preencha
          <Input tabIndex={-1} autoComplete="off" {...field('website')} />
        </label>
      </div>
      <Button
        type="submit"
        disabled={submitting}
        variant="accent"
        className="mt-4 w-full"
      >
        {submitting ? 'Enviando…' : 'Pedir acesso'}
      </Button>
    </SafeForm>
  );
}
