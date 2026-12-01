'use client';

import { Alert, AlertDescription, Button, Input } from '@still-void/ui/react';
import { useState } from 'react';
import { ErrorAlert } from '@/components/feedback';
import { Modal } from '@/components/modal';
import { SafeForm } from '@/components/safe-form';
import { apiFetch } from '@/lib/client';

const ADMIN_ROLES = new Set(['super_admin', 'company_admin']);

/** Admin com 2FA desligado vê a recomendação em destaque (#1090, D5). */
export function MfaRecommendation({ role }: { role: string }) {
  if (!ADMIN_ROLES.has(role)) return null;
  return (
    <Alert variant="warning" className="mt-2 mb-3">
      <AlertDescription>
        <strong>Recomendado.</strong> A sua conta administra dados de saúde de
        pacientes. Com o segundo fator, uma senha vazada não basta para entrar.
      </AlertDescription>
    </Alert>
  );
}

/**
 * Desligar o próprio segundo fator (#1090, ADR-118): diálogo que explica o
 * risco e pede a senha atual e um código do autenticador (ou de recuperação).
 * As outras sessões são encerradas; esta continua.
 */
export function DisableOwnMfa({
  role,
  onDone,
}: {
  role: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="mt-4"
        onClick={() => setOpen(true)}
      >
        Desativar verificação em duas etapas
      </Button>
      {open && (
        <Modal
          title="Desativar verificação em duas etapas?"
          onClose={() => setOpen(false)}
        >
          <DisableMfaForm
            role={role}
            onCancel={() => setOpen(false)}
            onDone={onDone}
          />
        </Modal>
      )}
    </>
  );
}

function DisableMfaForm({
  role,
  onCancel,
  onDone,
}: {
  role: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/me/mfa/disable', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: password, code }),
      });
      onDone();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao desativar o segundo fator',
      );
      setSubmitting(false);
    }
  };

  return (
    <SafeForm onSubmit={submit}>
      <p className="mt-2 text-ink-3 text-sm">
        Manter o segundo fator é o recomendado: sem ele, quem descobrir a sua
        senha entra na sua conta.
        {ADMIN_ROLES.has(role) &&
          ' Como administrador, você vê dados de saúde de pacientes (LGPD).'}{' '}
        Ao desativar, as suas outras sessões são encerradas e os códigos de
        recuperação deixam de valer.
      </p>
      {error && <ErrorAlert message={error} />}
      <label className="mt-3 block font-medium text-sm">
        Senha atual
        <Input
          required
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1"
        />
      </label>
      <label className="mt-3 block font-medium text-sm">
        Código do autenticador ou de recuperação
        <Input
          required
          name="code"
          autoComplete="one-time-code"
          maxLength={20}
          value={code}
          onChange={(e) => setCode(e.target.value.trim())}
          className="mt-1"
        />
      </label>
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Manter ativo
        </Button>
        <Button type="submit" variant="destructive" disabled={submitting}>
          {submitting ? 'Desativando…' : 'Desativar'}
        </Button>
      </div>
    </SafeForm>
  );
}
