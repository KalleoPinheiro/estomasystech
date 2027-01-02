'use client';

import { Button, Input } from '@still-void/ui/react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/feedback';
import { FocusedMessage } from '@/components/focused-message';
import { SafeForm } from '@/components/safe-form';
import { apiFetch } from '@/lib/client';

export function ConfirmRequestForm({ token }: { token: string }) {
  const [cpf, setCpf] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/auth/access-request/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, cpf, phone }),
      });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao confirmar o pedido',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <FocusedMessage title="Pedido confirmado">
        Vamos conferir o seu COREN e responder por e-mail. Se o pedido for
        aprovado, você recebe o convite para criar a senha. Se você já tinha um
        pedido em análise, vale o primeiro.
      </FocusedMessage>
    );
  }

  return (
    <SafeForm onSubmit={handleSubmit}>
      {error && <ErrorAlert message={error} />}
      <label className="block font-medium text-sm">
        CPF
        <Input
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          placeholder="000.000.000-00"
          value={cpf}
          onChange={(e) => setCpf(e.target.value)}
          className="mt-1"
        />
      </label>
      <label className="mt-3 block font-medium text-sm">
        Celular
        <Input
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={30}
          placeholder="(11) 99999-0000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="mt-1"
        />
      </label>
      <Button
        type="submit"
        disabled={submitting}
        variant="accent"
        className="mt-4 w-full"
      >
        {submitting ? 'Confirmando…' : 'Confirmar pedido'}
      </Button>
    </SafeForm>
  );
}
