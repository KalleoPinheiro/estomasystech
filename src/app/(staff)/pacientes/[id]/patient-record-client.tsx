'use client';

import {
  Alert,
  AlertDescription,
  Button,
  Card,
  Icon,
} from '@still-void/ui/react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@still-void/ui/react/client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LoadingIndicator } from '@/components/feedback';
import { PageHeader } from '@/components/page-header';
import { PatientPhone } from '@/components/patient-phone';
import { StatusBadge } from '@/components/status-badge';
import { scrollFadeMask, useScrollEdges } from '@/components/use-scroll-edges';
import type {
  AnamnesisDto,
  CarePlanDto,
  ConditionDto,
  EvolutionNoteDto,
  LabExamDto,
  PartnerShareConsentDto,
  PatientDressingsDto,
  PatientDto,
  ProfessionalOptionDto,
} from '@/lib/dto';
import { formatCivilDate } from '@/lib/format';
import type { Loaded } from '@/lib/server/data/load-block';
import { useStaffAccess, useStaffIdentity } from '@/lib/staff-access';
import { AnamnesisSection } from './anamnesis-section';
import { GuardianPanel } from './guardian-panel';
import { LabExamsSection } from './lab-exams-section';
import { type PackageDto, PackagesSection } from './packages-section';
import { PartnerConsentPanel } from './partner-consent-panel';
import { QuickRegistrationBanner } from './quick-registration-banner';

/**
 * Abas pesadas carregadas só quando abertas (#615): a ficha abre em Anamnese e
 * o JS de Condições, Evoluções e Plano de cuidados só desce quando o usuário
 * troca de aba. Continuam renderizadas no servidor quando são a aba inicial.
 */
const tabLoading = () => <LoadingIndicator />;
const ConditionsSection = dynamic(
  () => import('./conditions-section').then((m) => m.ConditionsSection),
  { loading: tabLoading },
);
const EvolutionsSection = dynamic(
  () => import('./evolutions-section').then((m) => m.EvolutionsSection),
  { loading: tabLoading },
);
const DressingsSection = dynamic(
  () => import('./dressings-section').then((m) => m.DressingsSection),
  { loading: tabLoading },
);
const CarePlansSection = dynamic(
  () => import('./care-plans-section').then((m) => m.CarePlansSection),
  { loading: tabLoading },
);

/**
 * `api`: rota de que a aba depende — a aba só aparece para o papel que pode
 * usá-la (#199, mesma matriz da autorização). Atendente não vê as abas
 * clínicas nem dispara as leituras 403.
 */
const TABS = [
  { key: 'anamnese', label: 'Anamnese', api: '/api/patients/_/anamnesis' },
  { key: 'condicoes', label: 'Estomias e feridas', api: '/api/conditions' },
  {
    key: 'evolucoes',
    label: 'Evoluções (SOAP)',
    api: '/api/patients/_/evolutions',
  },
  {
    key: 'planoCuidados',
    label: 'Plano de Cuidados (SAE)',
    api: '/api/care-plans',
  },
  {
    key: 'pacotes',
    label: 'Plano de acompanhamento',
    api: '/api/patients/_/packages',
  },
] as const;

type TabKey = (typeof TABS)[number]['key'];
type Tab = (typeof TABS)[number];

const TAB_KEYS = TABS.map((t) => t.key);

/** Só a chave válida — qualquer outro valor de `?aba=` cai no padrão "anamnese" (PRONT-04). */
export function resolveInitialTab(param: string | null | undefined): TabKey {
  return TAB_KEYS.includes(param as TabKey) ? (param as TabKey) : 'anamnese';
}

type TabCounts = Partial<Record<TabKey, number>>;

const countActive = (items: readonly { status: string }[]) =>
  items.filter((item) => item.status === 'active').length;

/**
 * Contador só de itens ativos pra condições/planos — evolução não tem
 * estado ativo/resolvido, conta o total (PRONT-01).
 */
function tabCounts(blocks: PatientRecordClientProps): TabCounts {
  return {
    condicoes: countActive(blocks.conditions?.data ?? []),
    evolucoes: blocks.evolutions?.data?.length ?? 0,
    planoCuidados: countActive(blocks.carePlans?.data ?? []),
  };
}

function tabLabel(tab: Tab, counts: TabCounts): string {
  const count = counts[tab.key] ?? 0;
  return count > 0 ? `${tab.label} (${count})` : tab.label;
}

const EXPORT_TITLE = 'Exportação completa dos dados do titular (LGPD art. 18)';

/**
 * Ações secundárias da ficha. No celular (< 768px) viram o menu "Mais ações":
 * dois links soltos em linha tinham ~20px de altura e o de exportação parecia
 * desabilitado (#525). No computador seguem como links, com altura de toque
 * para quem usa a tela sensível ao toque.
 */
function PatientHeaderActions({
  consentHref,
  exportHref,
}: {
  consentHref: string;
  /** `null` quando o papel não pode exportar: o item some. */
  exportHref: string | null;
}) {
  // As duas variantes vão no HTML e o CSS escolhe: `useMediaQuery` é falso no servidor, e
  // trocar de variante ao hidratar empurrava o conteúdo (CLS, #552).
  return (
    <>
      <div className="md:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline">
              Mais ações <Icon name="chevron-down" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem asChild className="min-h-11">
              <Link href={consentHref}>Termo de consentimento</Link>
            </DropdownMenuItem>
            {exportHref ? (
              <DropdownMenuItem asChild className="min-h-11">
                <a
                  href={exportHref}
                  target="_blank"
                  rel="noreferrer"
                  title={EXPORT_TITLE}
                >
                  Exportar dados (LGPD)
                </a>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <span className="hidden flex-wrap gap-x-4 gap-y-1 font-medium text-sm md:flex">
        <Link href={consentHref} className="text-accent-ink hover:underline">
          Termo de consentimento
        </Link>
        {exportHref ? (
          <a
            href={exportHref}
            target="_blank"
            rel="noreferrer"
            className="text-accent-ink hover:underline"
            title={EXPORT_TITLE}
          >
            Exportar dados (LGPD)
          </a>
        ) : null}
      </span>
    </>
  );
}

function PatientHeader({
  patient,
  canExport,
}: {
  patient: PatientDto;
  /** Decidido no servidor pela matriz de papéis da API (#185). */
  canExport: boolean;
}) {
  const exportPath = `/api/patients/${patient.id}/export`;
  return (
    <PageHeader
      leading={
        <Link
          href="/pacientes"
          className="inline-flex min-h-11 items-center gap-1 text-accent-ink text-sm hover:underline"
        >
          <Icon name="chevron-left" /> Pacientes
        </Link>
      }
      title={patient.fullName}
      badge={
        <StatusBadge
          status={patient.active ? 'confirmed' : 'cancelled'}
          label={patient.active ? 'Ativo' : 'Inativo'}
        />
      }
      description={
        <span className="break-words">
          <PatientPhone
            phone={patient.phone}
            needsCorrection={patient.phoneNeedsCorrection}
          />{' '}
          {patient.email ? ` · ${patient.email}` : ''}
          {patient.birthDate
            ? ` · nasc. ${formatCivilDate(patient.birthDate)}`
            : ''}
          {patient.cpfMasked ? ` · CPF ${patient.cpfMasked}` : ''}
        </span>
      }
      actions={
        <PatientHeaderActions
          consentHref={`/documentos/consentimento/${patient.id}`}
          exportHref={canExport ? exportPath : null}
        />
      }
    />
  );
}

function AllergyBanner({ allergies }: { allergies?: string }) {
  if (!allergies) {
    return null;
  }
  return (
    <Alert
      variant="danger"
      className="mb-6"
      icon={<Icon name="alert-triangle" />}
    >
      <AlertDescription className="font-bold">
        Alergias: {allergies}
      </AlertDescription>
    </Alert>
  );
}

/** Papel sem nenhuma aba (ex.: Atendente): aviso em vez de alerta de erro. */
function NoRecordSections({ loading }: { loading: boolean }) {
  if (loading) return <LoadingIndicator />;
  return (
    <Card className="p-5" data-record-restricted>
      <p className="text-ink-2 text-sm">
        As seções clínicas do prontuário são restritas a profissionais e
        administradores da clínica.
      </p>
    </Card>
  );
}

/**
 * Guarda de troca de aba (issue #66): SOAP em edição ou anamnese alterada
 * pedem confirmação antes de descartar. Extraído em hook próprio para manter
 * a complexidade de `PatientRecordPage` dentro do limite do projeto.
 */
function useDirtyTabGuard(tab: TabKey) {
  const [evolutionsDirty, setEvolutionsDirty] = useState(false);
  const [anamnesisDirty, setAnamnesisDirty] = useState(false);
  const [labExamsDirty, setLabExamsDirty] = useState(false);
  const [dressingsDirty, setDressingsDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<TabKey | null>(null);

  const isCurrentTabDirty =
    (tab === 'evolucoes' && (evolutionsDirty || dressingsDirty)) ||
    (tab === 'anamnese' && (anamnesisDirty || labExamsDirty));

  const requestTabChange = (
    nextTab: TabKey,
    setTab: (next: TabKey) => void,
  ) => {
    if (nextTab === tab) return;
    if (isCurrentTabDirty) {
      setPendingTab(nextTab);
      return;
    }
    setTab(nextTab);
  };

  const confirmDiscardAndSwitch = (setTab: (next: TabKey) => void) => {
    if (pendingTab) {
      setTab(pendingTab);
    }
    setPendingTab(null);
  };

  return {
    pendingTab,
    setEvolutionsDirty,
    setAnamnesisDirty,
    setLabExamsDirty,
    setDressingsDirty,
    requestTabChange,
    confirmDiscardAndSwitch,
    cancelPendingTab: () => setPendingTab(null),
  };
}

/** Bloco lido no servidor; `null` quando o papel não usa a aba (nada foi lido). */
type Block<T> = Loaded<T> | null;

export interface PatientRecordClientProps {
  patient: PatientDto;
  /** Exportação LGPD: decidida no servidor pela mesma matriz de papéis da API (#185). */
  canExport: boolean;
  /** Admin gera a proposta do plano de acompanhamento em PDF (#964). */
  canProposePlan?: boolean;
  /** `?aba=` da URL; valor inválido cai em «anamnese» (PRONT-04). */
  initialTab?: string;
  /** `?consulta=` da URL: abre a nova evolução já nessa consulta (DEV-267). */
  initialAppointmentId?: string;
  anamnesis: Block<AnamnesisDto | null>;
  conditions: Block<ConditionDto[]>;
  evolutions: Block<EvolutionNoteDto[]>;
  carePlans: Block<CarePlanDto[]>;
  packages: Block<PackageDto[]>;
  partnerConsent: Block<PartnerShareConsentDto | null>;
  professionals: Block<ProfessionalOptionDto[]>;
  /** Curativo em etapas (#963): registros, consultas e insumos para o formulário. */
  dressings?: Block<PatientDressingsDto>;
  /** Exames laboratoriais seriados (#967) na aba Anamnese. */
  labExams?: Block<LabExamDto[]>;
}

/**
 * Ficha do paciente (#552, ADR-080): o servidor lê paciente e prontuário e
 * entrega tudo no HTML; aqui só moram a aba ativa, a guarda de descarte e as
 * mutações. Depois de gravar, `router.refresh()` relê o servidor — o estado
 * local deixou de ser a fonte da verdade.
 */
export function PatientRecordClient(props: PatientRecordClientProps) {
  const { patient, canExport } = props;
  const id = patient.id;
  const router = useRouter();
  const refresh = () => router.refresh();
  const [tab, setTabState] = useState<TabKey>(() =>
    resolveInitialTab(props.initialTab),
  );
  // Vale uma vez: trocar de aba ou registrar a evolução encerra o pedido da URL.
  const [openAppointmentId, setOpenAppointmentId] = useState(
    props.initialAppointmentId,
  );
  const setTab = (next: TabKey) => {
    setTabState(next);
    setOpenAppointmentId(undefined);
    // `history` e não `router.replace`: trocar de aba não pode reler o prontuário
    // no servidor (seriam 6 leituras auditadas por clique). O Next sincroniza a URL.
    window.history.replaceState(null, '', `/pacientes/${id}?aba=${next}`);
  };
  const can = useStaffAccess();
  const identity = useStaffIdentity();
  const visibleTabs = TABS.filter((item) => can(item.api));
  // Aba pedida (URL/clique) se o papel a vê; senão a primeira visível.
  const activeTab: TabKey | undefined = visibleTabs.some((t) => t.key === tab)
    ? tab
    : visibleTabs[0]?.key;
  const {
    pendingTab,
    setEvolutionsDirty,
    setAnamnesisDirty,
    setLabExamsDirty,
    setDressingsDirty,
    requestTabChange,
    confirmDiscardAndSwitch,
    cancelPendingTab,
  } = useDirtyTabGuard(activeTab ?? tab);

  // Vindo da consulta a ficha abre rolada no formulário (DEV-267): o aviso de
  // alergias desce para junto dele, uma vez só na página.
  const [fromAppointment] = useState(Boolean(props.initialAppointmentId));
  const allergyBanner = (
    <AllergyBanner allergies={props.anamnesis?.data?.allergies} />
  );

  return (
    <div>
      <PatientHeader patient={patient} canExport={canExport} />
      <QuickRegistrationBanner patient={patient} />
      {!fromAppointment && allergyBanner}
      <GuardianPanel patient={patient} onChanged={refresh} />
      {can('/api/patients/_/partner-consent') && (
        <PartnerConsentPanel
          patientId={id}
          consent={props.partnerConsent?.data ?? null}
          onChanged={refresh}
        />
      )}

      <div data-record-start className="scroll-mt-4">
        {fromAppointment && allergyBanner}
        {activeTab === undefined ? (
          <NoRecordSections loading={identity?.loading ?? false} />
        ) : (
          <Tabs
            value={activeTab}
            onValueChange={(next) => requestTabChange(next as TabKey, setTab)}
          >
            <RecordTabsList
              tabs={visibleTabs}
              activeTab={activeTab}
              blocks={props}
            />

            <TabsContent value={activeTab}>
              <Card className="p-5">
                <RecordTabPanel
                  tab={activeTab}
                  patientId={id}
                  blocks={props}
                  openAppointmentId={openAppointmentId}
                  onChanged={refresh}
                  onEvolutionSaved={() => {
                    setTab('evolucoes');
                    refresh();
                  }}
                  onAnamnesisDirtyChange={setAnamnesisDirty}
                  onLabExamsDirtyChange={setLabExamsDirty}
                  onEvolutionsDirtyChange={setEvolutionsDirty}
                  onDressingsDirtyChange={setDressingsDirty}
                />
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>

      <AlertDialog
        open={pendingTab !== null}
        onOpenChange={(open) => !open && cancelPendingTab()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              Há texto não salvo nesta aba. Trocar de aba agora descarta o que
              foi digitado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDiscardAndSwitch(setTab)}>
              Descartar e trocar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Abas da ficha: rolagem horizontal no celular, com a aba ativa sempre visível. */
function RecordTabsList({
  tabs,
  activeTab,
  blocks,
}: {
  tabs: readonly Tab[];
  activeTab: TabKey;
  blocks: PatientRecordClientProps;
}) {
  // Estado, não `ref`: os efeitos precisam rodar quando a lista aparece.
  const [tabListEl, setTabListEl] = useState<HTMLDivElement | null>(null);
  // No celular a lista de abas rola na horizontal (#198): a aba ativa sempre
  // entra na área visível, inclusive quando vem de `?aba=` na URL.
  useEffect(() => {
    tabListEl
      ?.querySelector<HTMLElement>(`[data-tab-key="${activeTab}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [activeTab, tabListEl]);
  const tabEdges = useScrollEdges(tabListEl);
  const tabMask = scrollFadeMask(tabEdges);
  const counts = tabCounts(blocks);
  const scrollTabs = (direction: 1 | -1) =>
    tabListEl?.scrollBy({
      left: direction * tabListEl.clientWidth * 0.7,
      behavior: 'smooth',
    });
  return (
    <div className="relative flex min-w-0 max-w-full">
      <TabsList
        ref={setTabListEl}
        aria-label="Seções do prontuário"
        // Indício de rolagem (#525): borda esmaecida onde há mais abas
        // escondidas e `scroll-snap` para a rolagem parar numa aba inteira.
        // A folga da rolagem deixa a aba ativa fora de baixo das setas.
        className="snap-x snap-proximity scroll-px-11"
        style={
          tabMask ? { maskImage: tabMask, WebkitMaskImage: tabMask } : undefined
        }
      >
        {tabs.map((item) => (
          <TabsTrigger
            key={item.key}
            value={item.key}
            data-tab-key={item.key}
            // shrink-0 (#198): o gatilho da lib é flex-shrink 1 com
            // nowrap — em 390px os rótulos encolhiam e se sobrepunham em
            // vez de a lista rolar.
            className={
              item.key === 'pacotes'
                ? 'ml-auto shrink-0 snap-start'
                : 'shrink-0 snap-start'
            }
          >
            {tabLabel(item, counts)}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabEdges.start && (
        <TabScrollButton side="left" onClick={() => scrollTabs(-1)} />
      )}
      {tabEdges.end && (
        <TabScrollButton side="right" onClick={() => scrollTabs(1)} />
      )}
    </div>
  );
}

/**
 * Seta na borda que esconde abas: a borda esmaecida sozinha passava
 * despercebida no celular. Fora da leitura de tela e do Tab porque as setas do
 * teclado já percorrem as abas e as trazem para a vista.
 */
function TabScrollButton({
  side,
  onClick,
}: {
  side: 'left' | 'right';
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-hidden="true"
      tabIndex={-1}
      data-tab-scroll={side}
      onClick={onClick}
      className={`absolute inset-y-0 h-auto min-h-0 w-11 min-w-0 rounded-md bg-surface-2 p-0 text-accent-ink ${
        side === 'left' ? 'left-0' : 'right-0'
      }`}
    >
      <Icon name={side === 'left' ? 'chevron-left' : 'chevron-right'} />
    </Button>
  );
}

interface RecordTabPanelProps {
  tab: TabKey;
  patientId: string;
  blocks: PatientRecordClientProps;
  openAppointmentId?: string;
  onChanged: () => void;
  onEvolutionSaved: () => void;
  onAnamnesisDirtyChange: (dirty: boolean) => void;
  onLabExamsDirtyChange: (dirty: boolean) => void;
  onEvolutionsDirtyChange: (dirty: boolean) => void;
  onDressingsDirtyChange: (dirty: boolean) => void;
}

function RecordTabPanel(props: RecordTabPanelProps) {
  const { tab, patientId, blocks } = props;
  if (tab === 'condicoes') return <ConditionsPanel {...props} />;
  if (tab === 'evolucoes') return <EvolutionsPanel {...props} />;
  if (tab === 'pacotes') {
    return (
      <PackagesSection
        packages={blocks.packages}
        patientId={patientId}
        canPropose={blocks.canProposePlan ?? false}
      />
    );
  }
  if (tab === 'planoCuidados') return <CarePlansPanel {...props} />;
  return <AnamnesisPanel {...props} />;
}

function ConditionsPanel({
  patientId,
  blocks,
  onChanged,
}: RecordTabPanelProps) {
  return (
    <ConditionsSection
      patientId={patientId}
      conditions={blocks.conditions?.data ?? []}
      error={blocks.conditions?.error ?? null}
      isLoading={false}
      onChanged={onChanged}
      onRetry={onChanged}
    />
  );
}

function EvolutionsPanel({
  patientId,
  blocks,
  openAppointmentId,
  onChanged,
  onEvolutionSaved,
  onEvolutionsDirtyChange,
  onDressingsDirtyChange,
}: RecordTabPanelProps) {
  return (
    <>
      <EvolutionsSection
        patientId={patientId}
        evolutions={blocks.evolutions?.data ?? []}
        professionals={blocks.professionals?.data ?? []}
        error={blocks.evolutions?.error ?? null}
        isLoading={false}
        onSaved={onEvolutionSaved}
        onRetry={onChanged}
        onDirtyChange={onEvolutionsDirtyChange}
        dressings={blocks.dressings?.data?.records}
        appointments={blocks.dressings?.data?.appointments}
        openAppointmentId={openAppointmentId}
      />
      <DressingsPanel
        patientId={patientId}
        blocks={blocks}
        onChanged={onChanged}
        onDirtyChange={onDressingsDirtyChange}
      />
    </>
  );
}

function CarePlansPanel({ patientId, blocks, onChanged }: RecordTabPanelProps) {
  return (
    <CarePlansSection
      patientId={patientId}
      conditions={blocks.conditions?.data ?? []}
      plans={blocks.carePlans?.data ?? []}
      error={blocks.carePlans?.error ?? null}
      isLoading={false}
      onChanged={onChanged}
      onRetry={onChanged}
    />
  );
}

function AnamnesisPanel({
  patientId,
  blocks,
  onChanged,
  onAnamnesisDirtyChange,
  onLabExamsDirtyChange,
}: RecordTabPanelProps) {
  const anamnesis = blocks.anamnesis?.data ?? null;
  return (
    <>
      <AnamnesisSection
        key={anamnesis ? anamnesis.updatedAt : 'empty'}
        patientId={patientId}
        anamnesis={anamnesis}
        error={blocks.anamnesis?.error ?? null}
        isLoading={false}
        onSaved={onChanged}
        onRetry={onChanged}
        onDirtyChange={onAnamnesisDirtyChange}
      />
      <LabExamsPanel
        patientId={patientId}
        block={blocks.labExams}
        onChanged={onChanged}
        onDirtyChange={onLabExamsDirtyChange}
      />
    </>
  );
}

/** Exames laboratoriais seriados (#967) na aba Anamnese, só quando lidos. */
function LabExamsPanel({
  patientId,
  block,
  onChanged,
  onDirtyChange,
}: {
  patientId: string;
  block?: Block<LabExamDto[]>;
  onChanged: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  if (!block) return null;
  return (
    <LabExamsSection
      patientId={patientId}
      exams={block.data ?? []}
      error={block.error}
      onChanged={onChanged}
      onRetry={onChanged}
      onDirtyChange={onDirtyChange}
    />
  );
}

/**
 * Curativos da consulta (#963, T4b) na aba Evoluções: o curativo é parte do
 * atendimento, então fica ao lado da evolução, com o formulário recolhido.
 * Sem o bloco (papel que não lê, ou leitura não feita), a seção não aparece.
 */
function DressingsPanel({
  patientId,
  blocks,
  onChanged,
  onDirtyChange,
}: {
  patientId: string;
  blocks: PatientRecordClientProps;
  onChanged: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  if (!blocks.dressings) return null;
  return (
    <section
      aria-labelledby="curativos-titulo"
      className="mt-6 border-border border-t pt-5"
    >
      <h2 id="curativos-titulo" className="mb-3 font-semibold text-lg">
        Curativos
      </h2>
      <DressingsSection
        patientId={patientId}
        data={blocks.dressings.data}
        conditions={blocks.conditions?.data ?? []}
        error={blocks.dressings.error}
        isLoading={false}
        onSaved={onChanged}
        onRetry={onChanged}
        onDirtyChange={onDirtyChange}
      />
    </section>
  );
}
