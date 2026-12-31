'use client';

import { Button, Card, NativeSelect } from '@still-void/ui/react';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorAlert, LoadingIndicator } from '@/components/feedback';
import { SafeForm } from '@/components/safe-form';
import { apiFetch } from '@/lib/client';
import type { ProfessionalDto } from '@/lib/dto';
import { useApiQuery } from '@/lib/use-api-query';

export interface LinkedProfessional {
  fullName: string;
  registry: string | null;
}

const withRegistry = ({ fullName, registry }: LinkedProfessional) =>
  registry ? `${fullName} (${registry})` : fullName;

/**
 * "Meu cadastro profissional" (DEV-254): o admin que também atende liga a
 * própria conta ao cadastro dele. Ligada, a tela só mostra: não há troca.
 */
export function OwnProfessionalCard({
  professional,
  onLinked,
}: {
  professional: LinkedProfessional | null;
  onLinked: () => void;
}) {
  return (
    <Card as="section" className="p-4">
      <h2 className="font-semibold text-base">Meu cadastro profissional</h2>
      {professional ? (
        <>
          <p className="mt-1 text-sm">
            <strong>{professional.fullName}</strong>
            {professional.registry && ` · ${professional.registry}`}
          </p>
          <p className="mt-1 text-ink-3 text-sm">
            As evoluções, os curativos e os planos de cuidados que você escreve
            saem em nome deste cadastro.
          </p>
        </>
      ) : (
        <LinkForm onLinked={onLinked} />
      )}
    </Card>
  );
}

function LinkForm({ onLinked }: { onLinked: () => void }) {
  const professionals = useApiQuery<ProfessionalDto[]>('/api/professionals');
  const [selected, setSelected] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (professionals.isLoading) return <LoadingIndicator />;
  if (professionals.error) return <ErrorAlert message={professionals.error} />;

  const active = (professionals.data ?? []).filter((item) => item.active);
  if (active.length === 0) {
    return (
      <p className="mt-1 text-ink-3 text-sm">
        Você também atende? Cadastre-se antes em{' '}
        <Link href="/profissionais" className="text-accent-ink hover:underline">
          Profissionais
        </Link>{' '}
        e volte aqui para ligar a sua conta.
      </p>
    );
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/me/professional', {
        method: 'POST',
        body: JSON.stringify({ professionalId: selected }),
      });
      onLinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao ligar a conta');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeForm onSubmit={handleSubmit}>
      <p className="mt-1 mb-3 text-ink-3 text-sm">
        Você também atende? Ligue a sua conta ao seu cadastro. As evoluções, os
        curativos e os planos de cuidados que você escrever daqui em diante saem
        em nome dessa pessoa; os registros antigos não mudam. A ligação não se
        desfaz pela tela: confira o nome antes de confirmar.
      </p>
      {error && <ErrorAlert message={error} />}
      <label className="block font-medium text-sm">
        Profissional
        <NativeSelect
          required
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          className="mt-1"
        >
          <option value="">Escolha o seu cadastro</option>
          {active.map((item) => (
            <option key={item.id} value={item.id}>
              {withRegistry(item)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <Button
        type="submit"
        disabled={submitting || !selected}
        variant="accent"
        className="mt-4"
      >
        {submitting ? 'Ligando…' : 'Ligar à minha conta'}
      </Button>
    </SafeForm>
  );
}
