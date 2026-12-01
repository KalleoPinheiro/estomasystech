'use client';

import { Button, Textarea } from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useId, useState } from 'react';
import { FAMILY_CARE_MAX } from '@/domain/taxonomy/family-care';
import { unwrapAction } from '@/lib/action-result';
import type { ClinicNursingDiagnosisDto } from '@/lib/dto';
import { setClinicDiagnosisFamilyCare } from './diagnosticos/diagnosis-actions';

/**
 * Cuidados para paciente e família de um item do catálogo (PRO-RN-55). O texto é sugerido ao
 * plano quando o diagnóstico entra nele; mudar aqui não altera planos que já o copiaram.
 */
export function ClinicDiagnosisFamilyCare({
  diagnosis,
}: {
  diagnosis: ClinicNursingDiagnosisDto;
}) {
  const { toast } = useToast();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(diagnosis.familyCare ?? '');
  // Versão de quando o editor abriu (#1080): outra edição no meio é recusada.
  const [expectedVersion, setExpectedVersion] = useState(diagnosis.version);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await unwrapAction(
        setClinicDiagnosisFamilyCare({
          id: diagnosis.id,
          familyCare: text.trim() === '' ? null : text,
          ...(expectedVersion === undefined ? {} : { expectedVersion }),
        }),
      );
      toast({ description: 'Cuidados salvos', variant: 'success' });
      setOpen(false);
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao salvar os cuidados',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-2 flex flex-col gap-1">
        {diagnosis.familyCare && (
          <p className="whitespace-pre-line text-ink-2 text-xs">
            {diagnosis.familyCare}
          </p>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setText(diagnosis.familyCare ?? '');
            setExpectedVersion(diagnosis.version);
            setOpen(true);
          }}
          className="min-h-11 self-start"
        >
          {diagnosis.familyCare
            ? 'Editar cuidados para a família'
            : 'Escrever cuidados para a família'}
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <label htmlFor={fieldId} className="font-medium text-xs">
        Cuidados para paciente e família (linguagem simples)
      </label>
      <Textarea
        id={fieldId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={FAMILY_CARE_MAX}
        disabled={saving}
        rows={4}
      />
      <p className="text-ink-3 text-xs">
        Sugerido ao plano quando este diagnóstico entra nele. Planos que já usam
        o texto antigo não mudam.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="accent"
          size="sm"
          disabled={saving}
          onClick={() => void save()}
          className="min-h-11"
        >
          {saving ? 'Salvando…' : 'Salvar cuidados'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => setOpen(false)}
          className="min-h-11"
        >
          Cancelar
        </Button>
      </div>
    </div>
  );
}
