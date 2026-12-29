'use client';

import {
  Alert,
  AlertDescription,
  Button,
  Card,
  Checkbox,
  Icon,
  Input,
  Prose,
} from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import Image from 'next/image';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useId,
  useState,
} from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { ErrorAlert } from '@/components/feedback';
import { FilePicker } from '@/components/file-picker';
import { type ActionResult, unwrapAction } from '@/lib/action-result';
import { formatDateTime } from '@/lib/format';
import { acceptConsent, revokeConsent } from './actions';

/** Finalidade do termo (#216): TCLE de tratamento ou autorização de imagem. */
export type ConsentPurposeDto = 'treatment' | 'image';

export interface ConsentStatusDto {
  consentText: string;
  accepted: boolean;
  acceptedAt: string | null;
  /** Quem está logado pode assinar (o representante legal só pelo menor; #372). */
  canSign?: boolean;
  /** Parentesco de quem assinou pelo menor; nulo quando foi o próprio paciente. */
  signedByRelationship?: string | null;
  /** O aceite do representante venceu 90 dias após os 18 anos (#375). */
  representativeExpired?: boolean;
}

interface ConsentCopy {
  acceptedLabel: string;
  pendingTitle: string;
  acceptButton: string;
  agreeLabel: string;
  revokeButton: string;
  revokeTitle: string;
  revokeDescription: string;
}

const COPY: Record<ConsentPurposeDto, ConsentCopy> = {
  treatment: {
    acceptedLabel: 'Termo de consentimento do tratamento aceito',
    pendingTitle: 'Termo de consentimento do tratamento pendente',
    acceptButton: 'Li e aceito o termo de tratamento',
    agreeLabel: 'Li e concordo com o termo de tratamento',
    revokeButton: 'Revogar consentimento do tratamento',
    revokeTitle: 'Revogar consentimento do tratamento',
    revokeDescription:
      'Ao revogar, você retira a autorização para a clínica tratar seus dados de saúde daqui em diante. O prontuário já registrado continua guardado, porque a lei obriga. Confirma a revogação?',
  },
  image: {
    acceptedLabel: 'Termo de autorização de imagem aceito',
    pendingTitle: 'Termo de autorização de imagem pendente',
    acceptButton: 'Li e aceito o termo de imagem',
    agreeLabel: 'Li e concordo com o termo de imagem',
    revokeButton: 'Revogar autorização de imagem',
    revokeTitle: 'Revogar autorização de imagem',
    revokeDescription:
      'Ao revogar, o envio de novas fotos fica bloqueado até você aceitar o termo de imagem de novo. As fotos já registradas continuam no prontuário. Confirma a revogação?',
  },
};

interface OptimisticConsent {
  accepted: boolean;
  at: string;
  confirmed: boolean;
}

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

function resolveConsentStatus(
  serverStatus: ConsentStatusDto | null,
  local: OptimisticConsent | null,
): ConsentStatusDto | null {
  if (!serverStatus || !local || local.accepted === serverStatus.accepted) {
    return serverStatus;
  }
  return {
    ...serverStatus,
    accepted: local.accepted,
    acceptedAt: local.accepted ? local.at : serverStatus.acceptedAt,
  };
}

function formatAcceptedMessage(
  acceptedLabel: string,
  byRepresentative: boolean,
  acceptedAt: string | null,
) {
  const repSuffix = byRepresentative ? ' pelo representante legal' : '';
  const dateSuffix = acceptedAt ? ` em ${formatDateTime(acceptedAt)}` : '';
  return `${acceptedLabel}${repSuffix}${dateSuffix}.`;
}

function useOptimisticConsent(serverStatus: ConsentStatusDto | null) {
  // Resposta imediata ao toque (#623, CLS): o cartão do termo troca de altura
  // ao aceitar ou revogar, e a tela nova só chega do servidor depois da rede.
  // Trocar no toque mantém o salto dentro da janela de 500 ms da entrada do
  // usuário e o dado do servidor depois só confirma o que já está na tela.
  const [local, setLocal] = useState<OptimisticConsent | null>(null);
  // A cópia local vale até a tela nova chegar (sai quando a releitura termina,
  // no `finally`) e volta atrás se o servidor recusar (`catch`); se o servidor
  // confirmar antes, ela sai aqui e passa a valer o dado do servidor.
  useEffect(() => {
    if (local && serverStatus?.accepted === local.accepted) setLocal(null);
  }, [local, serverStatus?.accepted]);

  return {
    local,
    setLocal,
    status: resolveConsentStatus(serverStatus, local),
  };
}

interface ConsentMutationConfig {
  purpose: ConsentPurposeDto;
  optimisticAccepted: boolean;
  successMessage: string;
  fallbackError: string;
  confirmBeforeReload?: boolean;
  action: (input: {
    purpose: ConsentPurposeDto;
  }) => Promise<ActionResult<unknown>>;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
  setLocal: Dispatch<SetStateAction<OptimisticConsent | null>>;
  toast: ReturnType<typeof useToast>['toast'];
  onAccepted: () => void | Promise<void>;
}

async function executeConsentMutation(config: ConsentMutationConfig) {
  config.setBusy(true);
  config.setError(null);
  config.setLocal({
    accepted: config.optimisticAccepted,
    at: new Date().toISOString(),
    confirmed: false,
  });
  try {
    await unwrapAction(config.action({ purpose: config.purpose }));
    // Aviso só depois do servidor confirmar; no aceite, o botão de revogar vale junto.
    config.toast({ description: config.successMessage, variant: 'success' });
    if (config.confirmBeforeReload) {
      config.setLocal((current) => current && { ...current, confirmed: true });
    }
    await config.onAccepted();
  } catch (err) {
    const message = errorMessage(err, config.fallbackError);
    config.setLocal(null);
    config.setError(message);
    config.toast({ description: message, variant: 'danger' });
  } finally {
    // Sai do estado ocupado mesmo no sucesso: quem confirma o aceite na tela é
    // o status recarregado pelo pai, e essa recarga pode falhar. Se o estado
    // ficasse preso aqui, o botão morria desabilitado e o envio de foto
    // (COMP3-01) seguia bloqueado sem caminho de volta. O POST é idempotente
    // (rota devolve o aceite existente), então tentar de novo é seguro.
    config.setBusy(false);
    config.setLocal(null);
  }
}

function AcceptedConsentView({
  status,
  copy,
  local,
  error,
  revoking,
  purpose,
  asRepresentative,
  onAccepted,
  onRevoke,
}: {
  status: ConsentStatusDto;
  copy: ConsentCopy;
  local: OptimisticConsent | null;
  error: string | null;
  revoking: boolean;
  purpose: ConsentPurposeDto;
  asRepresentative: boolean;
  onAccepted: () => void | Promise<void>;
  onRevoke: () => void;
}) {
  const byRepresentative = Boolean(status.signedByRelationship);
  const unconfirmed = local?.accepted === true && !local.confirmed;
  const canAcceptOwnName =
    byRepresentative && Boolean(status.canSign) && !asRepresentative;

  return (
    <div className="flex flex-col gap-2">
      {/* Enquanto o aceite é só otimista, o aviso fica fora da árvore de
          acessibilidade (o `Alert` de sucesso é um `role=status`, e o leitor
          de tela não pode anunciar um consentimento ainda não gravado): quem
          anuncia é o toast, que só sai depois da confirmação do servidor
          (#553, PR 2b). */}
      <div aria-hidden={local ? true : undefined}>
        <Alert variant="success" icon={<Icon name="check-circle" />}>
          <AlertDescription>
            {formatAcceptedMessage(
              copy.acceptedLabel,
              byRepresentative,
              status.acceptedAt,
            )}
          </AlertDescription>
        </Alert>
      </div>
      {error && <ErrorAlert message={error} />}
      {canAcceptOwnName && (
        <OwnNameAccept purpose={purpose} onAccepted={onAccepted} />
      )}
      {/* PORT-04: endpoint de revogação já existia sem nenhuma UI que o
          chamasse — LGPD art. 8º/18 exige caminho de revogação, não só de
          aceite. */}
      <ConfirmAction
        trigger={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={revoking || unconfirmed}
            // Reserva o lugar do botão até o servidor confirmar o aceite:
            // o cartão não muda de altura, e o botão só vale confirmado.
            className={unconfirmed ? 'invisible self-start' : 'self-start'}
          >
            {revoking ? 'Revogando…' : copy.revokeButton}
          </Button>
        }
        title={copy.revokeTitle}
        description={copy.revokeDescription}
        confirmLabel="Revogar"
        variant="danger"
        onConfirm={onRevoke}
      />
    </div>
  );
}

function PendingConsentView({
  status,
  copy,
  error,
  agreed,
  accepting,
  asRepresentative,
  onAgreedChange,
  onAccept,
}: {
  status: ConsentStatusDto;
  copy: ConsentCopy;
  error: string | null;
  agreed: boolean;
  accepting: boolean;
  asRepresentative: boolean;
  onAgreedChange: (checked: boolean) => void;
  onAccept: () => void;
}) {
  const showRepresentativeExpired =
    Boolean(status.representativeExpired) && !asRepresentative;

  // Ponto 2: Card permanece manual (não vira Alert — fora de escopo da phase).
  // Apenas documentado aqui; cores e estrutura continuam com classes warning.
  return (
    <Card as="section" className="border-warning bg-warning-soft p-4">
      <h2 className="mb-2 font-bold text-sm text-warning">
        {copy.pendingTitle}
      </h2>
      {showRepresentativeExpired && (
        <p className="mb-2 text-sm">
          O aceite feito pelo seu representante legal venceu 90 dias depois dos
          seus 18 anos. Leia e aceite em seu nome para continuar.
        </p>
      )}
      {error && <ErrorAlert message={error} />}
      <Prose
        tabIndex={0}
        role="region"
        aria-label="Texto do termo de consentimento"
        className="mb-3 max-h-48 overflow-y-auto whitespace-pre-wrap rounded border border-warning-soft bg-sv-surface p-3 text-sm"
      >
        {status.consentText}
      </Prose>
      <label className="mb-3 flex items-start gap-2 text-sm">
        {/* 44px: alvo de toque mínimo no celular (#127), o próprio input é medido. */}
        <Checkbox
          className="size-11 shrink-0"
          checked={agreed}
          onChange={(e) => onAgreedChange(e.target.checked)}
        />
        {copy.agreeLabel}
      </label>
      <Button
        type="button"
        disabled={accepting || !agreed}
        onClick={onAccept}
        variant="accent"
      >
        {accepting ? 'Registrando…' : copy.acceptButton}
      </Button>
    </Card>
  );
}

/**
 * Consentimento digital (O4.1): paciente lê o termo vigente e aceita no portal.
 * O status vem do pai (`PatientPortalView`) — o mesmo dado governa o envio de
 * foto (COMP3-01), então uma cópia só evita telas divergentes após o aceite.
 */
export function ConsentCard({
  status: serverStatus,
  onAccepted,
  purpose = 'treatment',
  asRepresentative = false,
}: {
  status: ConsentStatusDto | null;
  onAccepted: () => void | Promise<void>;
  purpose?: ConsentPurposeDto;
  /** Quem assina é o representante legal do menor (#372). */
  asRepresentative?: boolean;
}) {
  const copy = COPY[purpose];
  const { toast } = useToast();
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  // Consentimento explícito (#481, LGPD art. 8º): o botão só libera depois de marcar.
  const [agreed, setAgreed] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const { local, setLocal, status } = useOptimisticConsent(serverStatus);

  if (!status) return null;

  if (status.accepted) {
    const revoke = () =>
      void executeConsentMutation({
        purpose,
        optimisticAccepted: false,
        successMessage: 'Consentimento revogado',
        fallbackError: 'Erro ao revogar consentimento',
        action: revokeConsent,
        setBusy: setRevoking,
        setError,
        setLocal,
        toast,
        onAccepted,
      });

    return (
      <AcceptedConsentView
        status={status}
        copy={copy}
        local={local}
        error={error}
        revoking={revoking}
        purpose={purpose}
        asRepresentative={asRepresentative}
        onAccepted={onAccepted}
        onRevoke={revoke}
      />
    );
  }

  const accept = () =>
    void executeConsentMutation({
      purpose,
      optimisticAccepted: true,
      successMessage: copy.acceptedLabel,
      fallbackError: 'Erro ao registrar aceite',
      confirmBeforeReload: true,
      action: acceptConsent,
      setBusy: setAccepting,
      setError,
      setLocal,
      toast,
      onAccepted,
    });

  return (
    <PendingConsentView
      status={status}
      copy={copy}
      error={error}
      agreed={agreed}
      accepting={accepting}
      asRepresentative={asRepresentative}
      onAgreedChange={setAgreed}
      onAccept={accept}
    />
  );
}

/**
 * O paciente que já fez 18 anos confirma em nome próprio o termo que o
 * representante aceitou por ele (#372, ADR-032). Só aparece ao próprio
 * paciente: o representante vê o aceite dele e não precisa repetir.
 */
function OwnNameAccept({
  purpose,
  onAccepted,
}: {
  purpose: ConsentPurposeDto;
  onAccepted: () => void;
}) {
  const { toast } = useToast();
  const [sending, setSending] = useState(false);
  const accept = async () => {
    setSending(true);
    try {
      await unwrapAction(acceptConsent({ purpose }));
      toast({ description: 'Termo aceito em seu nome', variant: 'success' });
      onAccepted();
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao registrar aceite',
        variant: 'danger',
      });
    } finally {
      setSending(false);
    }
  };
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={sending}
      className="self-start"
      onClick={() => void accept()}
    >
      {sending ? 'Registrando…' : 'Aceitar em meu nome'}
    </Button>
  );
}

async function postPatientPhoto({
  file,
  conditionId,
  note,
}: {
  file: File;
  conditionId: string;
  note: string;
}) {
  const body = new FormData();
  body.append('file', file);
  body.append('conditionId', conditionId);
  if (note) body.append('note', note);
  const response = await fetch('/api/portal/patient/photos', {
    method: 'POST',
    body,
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(payload?.error ?? 'Erro ao enviar foto');
  }
}

/** Envio remoto de foto (O4.2) para condição ativa do próprio paciente. */
export function PatientPhotoUpload({
  conditionId,
  consentPending,
  byGuardian = false,
  onSent,
}: {
  conditionId: string;
  // Envio exige consentimento vigente (COMP3-01) — avisa antes de escolher o
  // arquivo. Enquanto o status não chegou (null no pai), não bloqueia a tela.
  consentPending: boolean;
  /** O responsável não aceita o termo (ato do titular, ADR-027): a mensagem muda. */
  byGuardian?: boolean;
  onSent: () => void;
}) {
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const noteId = useId();
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  // PORT-06: escolher o arquivo não envia mais na hora — só monta a prévia.
  // Toque errado na galeria não manda mais foto nenhuma sem confirmação.
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const selectFile = (file: File) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPendingFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPendingFile(null);
    setPreviewUrl(null);
  };

  const upload = async () => {
    if (!pendingFile) return;
    setSending(true);
    setError(null);
    try {
      await postPatientPhoto({ file: pendingFile, conditionId, note });
      clearSelection();
      setSent(true);
      setNote('');
      toast({ description: 'Foto enviada', variant: 'success' });
      onSent();
    } catch (err) {
      const message = errorMessage(err, 'Erro ao enviar foto');
      setError(message);
      toast({ description: message, variant: 'danger' });
    } finally {
      setSending(false);
    }
  };

  if (consentPending) {
    return (
      <Alert variant="warning" className="mt-2">
        <AlertDescription>
          {byGuardian
            ? 'O termo de imagem é aceito pelo próprio paciente. Enquanto isso não acontece, não é possível enviar fotos.'
            : 'Aceite o termo de imagem acima para enviar fotos à equipe.'}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-border bg-bg p-3">
      {error && <ErrorAlert message={error} />}
      {sent && (
        <p className="mb-2 text-success text-xs">
          Foto enviada — a equipe vai avaliar e retorna se for preciso antecipar
          sua consulta.
        </p>
      )}
      {/* Rótulo visível: o placeholder some ao digitar e não é rótulo (WCAG 3.3.2, #517). */}
      <label
        htmlFor={noteId}
        className="mb-1 block font-medium text-ink-2 text-xs"
      >
        Observação (opcional)
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Observação (opcional): dor, vazamento, vermelhidão…"
          className="h-8 min-w-48 flex-1 sm:pointer-fine:text-xs"
        />
        {/* Seletor em português (FilePicker, #518) — mesmo padrão de
            condition-photos.tsx (T16). `aria-label` preserva o nome acessível
            que o texto do <label> antigo dava ("Enviar foto"). PORT-06 (#93):
            escolher o arquivo só monta a prévia abaixo — não envia mais
            direto no `onChange`. */}
        <FilePicker
          accept="image/jpeg,image/png,image/webp"
          aria-label="Enviar foto"
          disabled={sending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) selectFile(file);
            e.target.value = '';
          }}
        />
      </div>
      {pendingFile && previewUrl && (
        <div className="mt-2 flex items-center gap-3 rounded border border-border bg-sv-surface p-2">
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded">
            <Image
              src={previewUrl}
              alt="Prévia da foto selecionada"
              fill
              unoptimized
              className="object-cover"
            />
          </div>
          <div className="flex flex-1 flex-col gap-1">
            <p className="text-ink-3 text-xs">{pendingFile.name}</p>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="accent"
                disabled={sending}
                onClick={() => void upload()}
              >
                {sending ? 'Enviando…' : 'Enviar'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={sending}
                onClick={clearSelection}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
