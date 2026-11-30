'use client';

import { Button, Card, Checkbox, Input, Textarea } from '@still-void/ui/react';
import { ErrorAlert, LoadingIndicator } from '@/components/feedback';
import { LETTERHEAD_FOOTER_MAX } from '@/domain/clinic/letterhead';
import type { ClinicRegistrationDto } from '@/lib/dto';
import { useApiQuery } from '@/lib/use-api-query';
import { useSavableForm } from '@/lib/use-savable-form';

interface LetterheadDraft {
  /** `null` = sem cor: bordas pretas, como antes. */
  color: string | null;
  footer: string;
}

/** Cor inicial ao ligar a cor do timbre: o preto de sempre, que a clínica troca. */
const FIRST_COLOR = '#000000';

/**
 * Timbre dos documentos (#965): cor de destaque (faixa lateral e linhas) e
 * texto do rodapé. Só o Admin de Empresa vê e edita, como a logo.
 */
export function LetterheadSection() {
  const { data, error } = useApiQuery<{ info: ClinicRegistrationDto }>(
    '/api/settings/clinic-info',
  );
  if (error) return <ErrorAlert message={error} />;
  if (!data) return <LoadingIndicator />;
  return (
    <LetterheadForm
      initial={{
        color: data.info.letterheadColor ?? null,
        footer: data.info.letterheadFooter ?? '',
      }}
    />
  );
}

function LetterheadForm({ initial }: { initial: LetterheadDraft }) {
  const { draft, setDraft, saveError, save } = useSavableForm<LetterheadDraft>({
    endpoint: '/api/settings/clinic-identity/letterhead',
    initialValue: initial,
    successMessage: 'Timbre salvo',
    errorFallback: 'Erro ao salvar o timbre',
  });

  return (
    <Card as="section" className="p-5">
      <h2 className="mb-1 font-semibold text-lg">Timbre dos documentos</h2>
      <p className="mb-4 text-ink-3 text-sm">
        A logo, a cor e o rodapé saem no relatório, no plano de cuidados, nos
        termos, no receituário e nos demais documentos. Sem cor, as linhas ficam
        pretas.
      </p>
      {saveError && <ErrorAlert message={saveError} />}
      <div className="flex max-w-xl flex-col gap-3">
        <label className="flex items-center gap-2 font-medium text-sm">
          <Checkbox
            checked={draft.color !== null}
            onChange={(e) =>
              setDraft({
                ...draft,
                color: e.target.checked ? FIRST_COLOR : null,
              })
            }
          />
          Usar cor de destaque
        </label>
        {draft.color !== null && (
          <label className="font-medium text-sm">
            Cor de destaque
            <Input
              type="color"
              value={draft.color}
              onChange={(e) => setDraft({ ...draft, color: e.target.value })}
              className="mt-1 h-10 w-20 p-1"
            />
          </label>
        )}
        <div>
          <label className="font-medium text-sm">
            Rodapé (contatos, COREN, CNPJ ou CPF)
            <Textarea
              value={draft.footer}
              maxLength={LETTERHEAD_FOOTER_MAX}
              rows={3}
              onChange={(e) => setDraft({ ...draft, footer: e.target.value })}
              className="mt-1"
            />
          </label>
          <span className="mt-1 block text-ink-3 text-xs">
            {draft.footer.length}/{LETTERHEAD_FOOTER_MAX} caracteres
          </span>
        </div>
      </div>
      <Button
        type="button"
        onClick={() => void save()}
        variant="accent"
        className="mt-4"
      >
        Salvar timbre
      </Button>
    </Card>
  );
}
