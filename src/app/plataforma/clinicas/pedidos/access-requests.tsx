'use client';

import { Button, Card, Icon, Textarea } from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AccessLinkField } from '@/components/access-link';
import {
  EmptyState,
  ErrorAlert,
  LoadingIndicator,
} from '@/components/feedback';
import { Modal } from '@/components/modal';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { REFUSAL_NOTE_MAX } from '@/domain/access-request/access-request';
import { apiFetch } from '@/lib/client';
import type { AccessRequestDto } from '@/lib/dto';
import { formatDateTime } from '@/lib/format';
import { useApiQuery } from '@/lib/use-api-query';

interface ApprovedRequest {
  clinicId: string;
  email: string;
  delivered: boolean;
  inviteUrl: string | null;
}

type Decision = 'approve' | 'refuse';

/**
 * Pedidos de acesso (DEV-274): quem já confirmou o e-mail espera aqui a decisão
 * do operador, que confere o COREN antes de aprovar.
 */
export function AccessRequests() {
  const { data, error, refresh } = useApiQuery<AccessRequestDto[]>(
    '/api/platform/access-requests',
  );
  const [approved, setApproved] = useState<ApprovedRequest | null>(null);

  return (
    <>
      <PageHeader
        leading={
          <Link
            href="/plataforma"
            className="inline-flex items-center gap-1 text-accent-ink text-sm hover:underline"
          >
            <Icon name="chevron-left" /> Clínicas
          </Link>
        }
        title="Pedidos de acesso"
        description="Profissionais que confirmaram o e-mail e esperam a sua decisão."
      />
      {approved && <ApprovedNotice approved={approved} />}
      <RequestsContent
        data={data}
        error={error}
        onRetry={refresh}
        onApproved={setApproved}
        onDecided={refresh}
      />
    </>
  );
}

/** O link só volta quando o e-mail não saiu: alguém precisa repassá-lo. */
function ApprovedNotice({ approved }: { approved: ApprovedRequest }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // O botão que tinha o foco sumiu com o pedido, e no celular o aviso nasce acima da tela.
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <Card as="section" role="status" className="flex flex-col gap-4 p-5">
      <p
        ref={ref}
        tabIndex={-1}
        className="scroll-mt-28 break-words text-sm outline-none"
      >
        {approved.delivered
          ? `Conta criada. O convite foi enviado para ${approved.email}.`
          : `Conta criada, mas o convite não saiu por e-mail. Repasse o link para ${approved.email}.`}
      </p>
      {approved.inviteUrl && (
        <AccessLinkField url={approved.inviteUrl} label="Link de convite" />
      )}
      <Link
        href={`/plataforma/clinicas/${approved.clinicId}`}
        className="text-accent-ink text-sm hover:underline"
      >
        Abrir a conta criada
      </Link>
    </Card>
  );
}

interface DecisionHandlers {
  onApproved: (approved: ApprovedRequest | null) => void;
  onDecided: () => void;
}

function RequestsContent({
  data,
  error,
  onRetry,
  ...handlers
}: DecisionHandlers & {
  data: AccessRequestDto[] | null;
  error: string | null;
  onRetry: () => void;
}) {
  if (error) return <ErrorAlert message={error} onRetry={onRetry} />;
  if (!data) return <LoadingIndicator />;
  const waiting = data.filter((request) => request.status === 'confirmed');
  const decided = data.filter((request) => request.status !== 'confirmed');
  return (
    <>
      {waiting.length === 0 ? (
        <EmptyState message="Nenhum pedido à espera." />
      ) : (
        <ul className="flex flex-col gap-4">
          {waiting.map((request) => (
            <li key={request.id}>
              <WaitingRequest request={request} {...handlers} />
            </li>
          ))}
        </ul>
      )}
      {decided.length > 0 && <DecidedRequests requests={decided} />}
    </>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-3">{label}</dt>
      <dd className="break-words">{value ?? '—'}</dd>
    </div>
  );
}

function WaitingRequest({
  request,
  onApproved,
  onDecided,
}: DecisionHandlers & { request: AccessRequestDto }) {
  const { toast } = useToast();
  const [asking, setAsking] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const decide = async (send: () => Promise<void>) => {
    setAsking(null);
    setBusy(true);
    setError(null);
    onApproved(null);
    try {
      await send();
      onDecided();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao decidir o pedido');
    } finally {
      setBusy(false);
    }
  };
  const base = `/api/platform/access-requests/${request.id}`;
  const approve = () =>
    decide(async () =>
      onApproved(
        await apiFetch<ApprovedRequest>(`${base}/approve`, { method: 'POST' }),
      ),
    );
  const refuse = (note: string | null) =>
    decide(async () => {
      const { notified } = await apiFetch<{ notified: boolean }>(
        `${base}/refuse`,
        { method: 'POST', body: JSON.stringify({ note }) },
      );
      toast({
        description: notified
          ? 'Pedido recusado. A profissional foi avisada por e-mail.'
          : 'Pedido recusado. O aviso por e-mail não saiu.',
        variant: notified ? 'success' : 'warning',
      });
    });

  return (
    <Card as="section" className="flex flex-col gap-4 p-5">
      <h2 className="font-semibold text-lg">{request.fullName}</h2>
      {error && <ErrorAlert message={error} />}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <Field label="Registro" value={request.registry} />
        <Field label="E-mail" value={request.email} />
        <Field label="Telefone" value={request.phone} />
        <Field label="CPF" value={request.cpfMasked} />
        <Field
          label="E-mail confirmado em"
          value={request.confirmedAt && formatDateTime(request.confirmedAt)}
        />
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="accent"
          disabled={busy}
          onClick={() => setAsking('approve')}
        >
          Aprovar
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => setAsking('refuse')}
        >
          Recusar
        </Button>
      </div>
      {asking === 'approve' && (
        <ApproveDialog
          request={request}
          onCancel={() => setAsking(null)}
          onConfirm={() => void approve()}
        />
      )}
      {asking === 'refuse' && (
        <RefuseDialog
          onCancel={() => setAsking(null)}
          onConfirm={(note) => void refuse(note)}
        />
      )}
    </Card>
  );
}

function ApproveDialog({
  request,
  onCancel,
  onConfirm,
}: {
  request: AccessRequestDto;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal title="Aprovar o pedido?" onClose={onCancel}>
      <div className="flex flex-col gap-3">
        <p className="break-words text-ink-3 text-sm">
          Antes, confira no site do Coren se o registro {request.registry} está
          ativo e no nome de {request.fullName}. Aprovar cria a conta e envia o
          convite para {request.email}.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="button" variant="accent" onClick={onConfirm}>
            Conferi, aprovar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function RefuseDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: (note: string | null) => void;
}) {
  const [note, setNote] = useState('');
  return (
    <Modal title="Recusar o pedido?" onClose={onCancel}>
      <div className="flex flex-col gap-3">
        <p className="text-ink-3 text-sm">
          A profissional recebe um aviso por e-mail, sem o motivo. CPF e
          telefone são apagados agora, e o resto do pedido, em 30 dias.
        </p>
        <label className="font-medium text-sm">
          Observação só para você (opcional)
          <Textarea
            maxLength={REFUSAL_NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1"
          />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => onConfirm(note.trim() || null)}
          >
            Recusar pedido
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function DecidedRequests({ requests }: { requests: AccessRequestDto[] }) {
  return (
    <Card as="section" className="flex flex-col gap-3 p-5">
      <h2 className="font-semibold text-lg">Decididos nos últimos 30 dias</h2>
      <ul className="flex flex-col gap-3 text-sm">
        {requests.map((request) => (
          <li key={request.id} className="flex flex-col items-start gap-1">
            <span className="font-medium">{request.fullName}</span>
            <StatusBadge
              status={request.status === 'approved' ? 'accepted' : 'rejected'}
              label={request.status === 'approved' ? 'Aprovado' : 'Recusado'}
            />
            <span className="text-ink-3">
              {request.registry}
              {request.decidedAt && ` · ${formatDateTime(request.decidedAt)}`}
            </span>
            {request.refusalNote && (
              <span className="whitespace-pre-line text-ink-3">
                {request.refusalNote}
              </span>
            )}
            {request.createdClinicId && (
              <Link
                href={`/plataforma/clinicas/${request.createdClinicId}`}
                className="text-accent-ink hover:underline"
              >
                Abrir a conta
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
