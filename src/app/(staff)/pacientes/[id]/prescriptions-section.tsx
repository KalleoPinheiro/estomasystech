'use client';

import { Badge, Button, Textarea } from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useEffect, useState } from 'react';
import { ErrorAlert } from '@/components/feedback';
import { apiFetch } from '@/lib/client';
import type { PrescriptionSummaryDto } from '@/lib/dto';
import { formatDateTime } from '@/lib/format';
import { useApiQuery } from '@/lib/use-api-query';

/** Mesmo limite do domínio (`PRESCRIPTION_FREE_TEXT_MAX`), sem puxar o domínio para o cliente. */
const FREE_TEXT_MAX = 2000;

const downloadUrl = (planId: string, prescriptionId: string) =>
  `/api/care-plans/${planId}/receituarios/${prescriptionId}`;

/**
 * Resultado do retorno do VIDaaS (#958): o servidor manda só um código; o texto
 * vem desta lista fechada, nunca da URL.
 */
export const SIGNATURE_RESULT_MESSAGES: Record<string, string> = {
  nao_configurado: 'A assinatura digital não está configurada neste ambiente.',
  fluxo_invalido:
    'A assinatura expirou ou foi iniciada em outra sessão. Tente de novo.',
  negado: 'A assinatura foi cancelada no aplicativo do certificado.',
  nao_permitido:
    'Só a profissional que emitiu o receituário pode assiná-lo, com o CPF cadastrado em Configurações.',
  ja_assinado: 'Este receituário já estava assinado.',
  falha_provedor:
    'O provedor do certificado não respondeu. Tente de novo em instantes.',
  cpf_divergente:
    'O certificado usado é de outro CPF. Assine com o seu próprio certificado.',
  assinatura_invalida:
    'A assinatura devolvida não passou na conferência ICP-Brasil. Nada foi gravado.',
};

/** Lê `?assinatura=` do retorno uma vez, avisa e limpa a URL (mantém a aba). */
function useSignatureResult(planId: string, onSigned: () => void) {
  const { toast } = useToast();
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda só ao montar; o resultado do retorno vem uma vez, na URL.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('assinatura');
    if (!result || url.searchParams.get('plano') !== planId) return;
    const reason = url.searchParams.get('motivo') ?? '';
    for (const key of ['assinatura', 'motivo', 'plano']) {
      url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url.pathname + url.search);
    if (result === 'ok') {
      onSigned();
      toast({
        description: 'Receituário assinado com certificado ICP-Brasil',
        variant: 'success',
      });
      return;
    }
    toast({
      description:
        SIGNATURE_RESULT_MESSAGES[reason] ??
        'Não foi possível assinar o receituário.',
      variant: 'danger',
    });
  }, []);
}

/**
 * Receituário de enfermagem (#956, ADR-116): emitir grava o que vai impresso
 * (intervenções do plano e observações) com o número `RCT-`. Cada emitido baixa
 * sempre igual; se o plano mudar, emite-se outro.
 */
export function PrescriptionsSection({ planId }: { planId: string }) {
  const { toast } = useToast();
  const {
    data: issued,
    error: listError,
    refresh,
  } = useApiQuery<PrescriptionSummaryDto[]>(
    `/api/care-plans/${planId}/receituarios`,
  );
  const [freeText, setFreeText] = useState('');
  const [saving, setSaving] = useState(false);
  const [signing, setSigning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useSignatureResult(planId, refresh);

  // Assinatura ICP-Brasil (#958): o servidor devolve a URL do VIDaaS e a
  // profissional autoriza no aplicativo; o retorno traz o resultado na URL.
  const sign = async (prescriptionId: string) => {
    setSigning(prescriptionId);
    setError(null);
    try {
      const { authorizeUrl } = await apiFetch<{ authorizeUrl: string }>(
        `${downloadUrl(planId, prescriptionId)}/assinatura`,
        { method: 'POST' },
      );
      // Mesma aba: o PSC devolve para o retorno, que volta a esta ficha.
      window.open(authorizeUrl, '_self');
    } catch (err) {
      setSigning(null);
      setError(
        err instanceof Error ? err.message : 'Erro ao iniciar a assinatura',
      );
    }
  };

  const issue = async () => {
    setSaving(true);
    setError(null);
    const submitted = freeText;
    try {
      const prescription = await apiFetch<PrescriptionSummaryDto>(
        `/api/care-plans/${planId}/receituarios`,
        {
          method: 'POST',
          body: JSON.stringify({ freeText: submitted.trim() || null }),
        },
      );
      // O que foi digitado durante o envio não foi emitido: fica no campo.
      setFreeText((current) => (current === submitted ? '' : current));
      refresh();
      toast({
        description: `Receituário ${prescription.documentNumber} emitido`,
        variant: 'success',
      });
      // Baixa na mesma aba: o PDF vem como anexo, a página fica onde está.
      window.open(downloadUrl(planId, prescription.id), '_self');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao emitir o receituário',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby={`receituario-${planId}`}
      className="flex flex-col gap-2"
    >
      <h4 id={`receituario-${planId}`} className="font-medium text-sm">
        Receituário
      </h4>
      {error && <ErrorAlert message={error} />}
      <label
        htmlFor={`receituario-obs-${planId}`}
        className="text-ink-3 text-sm"
      >
        Observações (opcional)
      </label>
      <Textarea
        id={`receituario-obs-${planId}`}
        value={freeText}
        maxLength={FREE_TEXT_MAX}
        rows={3}
        onChange={(event) => setFreeText(event.target.value)}
      />
      <Button
        type="button"
        className="self-start"
        disabled={saving}
        onClick={issue}
      >
        {saving ? 'Emitindo…' : 'Emitir receituário (PDF)'}
      </Button>
      {listError && <ErrorAlert message={listError} onRetry={refresh} />}
      {issued && issued.length > 0 && (
        <ul className="flex flex-col gap-2 text-sm">
          {issued.map((prescription) => (
            <li
              key={prescription.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1"
            >
              <a
                href={downloadUrl(planId, prescription.id)}
                download
                className="font-medium text-accent-ink hover:underline"
              >
                {prescription.documentNumber}
              </a>
              <span className="text-ink-3">
                emitido em {formatDateTime(prescription.issuedAt)}
              </span>
              {prescription.signedAt && (
                <Badge
                  variant="secondary"
                  title={`Assinado em ${formatDateTime(prescription.signedAt)}`}
                >
                  Assinado ICP-Brasil
                </Badge>
              )}
              {prescription.canSign && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={signing !== null}
                  onClick={() => sign(prescription.id)}
                >
                  {signing === prescription.id
                    ? 'Abrindo o certificado…'
                    : 'Assinar com certificado digital'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
