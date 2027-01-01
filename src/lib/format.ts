import type { CarePlanStatus } from '@/domain/clinical/care-plan';
import type { CarePlanDiagnosisType } from '@/domain/clinical/care-plan-diagnosis';
import type { InterventionPriority } from '@/domain/clinical/care-plan-intervention';
import { appTimeZone } from '@/domain/shared/time-zone';
import type { CarePlanDiagnosisDto } from '@/lib/dto';

export const formatCurrency = (cents: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    cents / 100,
  );

/** Fração (0.153) → "15,3%" — vírgula decimal pt-BR (REL-03). */
export const formatPercent = (fraction: number): string =>
  new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: 1,
  }).format(fraction);

/**
 * Data e hora no fuso da clínica (`APP_TIMEZONE`) com locale fixo: servidor e
 * navegador devolvem o mesmo texto, em qualquer fuso do aparelho (#543).
 */
export const formatDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: appTimeZone() });

/**
 * Data civil (nascimento, só dia): sem hora nem fuso, nunca desloca de dia
 * (ADR-073). Vale o dia `AAAA-MM-DD` do valor, que é gravado à meia-noite UTC;
 * `formatDate` o mostraria um dia antes em São Paulo.
 */
export const formatCivilDate = (value: string): string => {
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
};

export const formatTime = (iso: string): string =>
  new Date(iso).toLocaleTimeString('pt-BR', {
    timeZone: appTimeZone(),
    hour: '2-digit',
    minute: '2-digit',
  });

export const formatDateTime = (iso: string): string =>
  `${formatDate(iso)} ${formatTime(iso)}`;

export const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  completed: 'Concluída',
  cancelled: 'Cancelada',
  no_show: 'Faltou',
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  paid: 'Paga',
  cancelled: 'Cancelada',
};

export const STOMA_TYPE_LABELS: Record<string, string> = {
  colostomia: 'Colostomia',
  ileostomia: 'Ileostomia',
  urostomia: 'Urostomia',
  transversostomia: 'Transversostomia',
  gastrostomia: 'Gastrostomia',
};

/** Perfil da estomia (#960). */
export const STOMA_SURGERY_URGENCY_LABELS: Record<string, string> = {
  elective: 'Cirurgia eletiva',
  urgent: 'Cirurgia de urgência',
};

export const STOMA_PERMANENCE_LABELS: Record<string, string> = {
  temporary: 'Temporária',
  permanent: 'Definitiva',
};

export const STOMA_CONSTRUCTION_LABELS: Record<string, string> = {
  loop: 'Em alça',
  end: 'Terminal',
  double_barrel: 'Duplo barril',
};

export const STOMA_QUADRANT_LABELS: Record<string, string> = {
  right_upper: 'Quadrante superior direito',
  left_upper: 'Quadrante superior esquerdo',
  right_lower: 'Quadrante inferior direito',
  left_lower: 'Quadrante inferior esquerdo',
  midline: 'Linha média',
};

/** Avaliação de estomia (#960). */
export const STOMA_MUCOSA_COLOR_LABELS: Record<string, string> = {
  bright_red: 'Vermelho vivo',
  pink: 'Rosada',
  pale: 'Pálida',
  cyanotic: 'Cianótica',
  necrotic: 'Necrótica',
};

export const STOMA_SHAPE_LABELS: Record<string, string> = {
  round: 'Redondo',
  oval: 'Ovalado',
  irregular: 'Irregular',
};

export const STOMA_HEIGHT_LABELS: Record<string, string> = {
  protruding: 'Protrusa',
  flush: 'Plana',
  retracted: 'Retraída',
  prolapsed: 'Prolapsada',
};

export const STOMA_DRAINAGE_ANGLE_LABELS: Record<string, string> = {
  central: 'Central',
  upper: 'Voltada para cima',
  lower: 'Voltada para baixo',
  lateral: 'Lateral',
};

export const STOMA_EFFLUENT_LABELS: Record<string, string> = {
  formed: 'Fezes formadas',
  pasty: 'Fezes pastosas',
  semi_liquid: 'Fezes semilíquidas',
  liquid: 'Fezes líquidas',
  urine: 'Urina',
  gastric: 'Conteúdo gástrico',
};

export const APPLIANCE_PIECES_LABELS: Record<string, string> = {
  one_piece: 'Uma peça',
  two_piece: 'Duas peças',
};

export const APPLIANCE_BAG_LABELS: Record<string, string> = {
  drainable: 'Drenável',
  closed: 'Fechada',
  urostomy: 'Para urostomia (com válvula)',
};

export const APPLIANCE_PLATE_LABELS: Record<string, string> = {
  flat: 'Placa plana',
  convex: 'Placa convexa',
};

export const APPLIANCE_CUT_LABELS: Record<string, string> = {
  precut: 'Pré-cortada',
  cut_to_fit: 'Recortável',
  moldable: 'Moldável',
};

export const STOMA_ADJUVANT_LABELS: Record<string, string> = {
  powder: 'Pó',
  paste: 'Pasta',
  ring: 'Anel',
  barrier_spray: 'Spray protetor',
  belt: 'Cinto',
  filter: 'Filtro',
  other: 'Outro',
};

export const STOMA_SELF_CARE_LABELS: Record<string, string> = {
  cleaning: 'Limpeza',
  changing: 'Troca',
  emptying: 'Esvaziamento',
};

export const APPLIANCE_SOURCE_LABELS: Record<string, string> = {
  public_program: 'Programa público (polo)',
  health_plan: 'Convênio',
  purchase: 'Compra',
};

/** Braden (#962): texto de cada nota por item (Paranhos e Santos, 1999). */
export const BRADEN_OPTION_LABELS: Record<string, Record<number, string>> = {
  bradenSensory: {
    1: '1 · Totalmente limitada',
    2: '2 · Muito limitada',
    3: '3 · Levemente limitada',
    4: '4 · Nenhuma limitação',
  },
  bradenMoisture: {
    1: '1 · Completamente molhada',
    2: '2 · Muito molhada',
    3: '3 · Ocasionalmente molhada',
    4: '4 · Raramente molhada',
  },
  bradenActivity: {
    1: '1 · Acamado',
    2: '2 · Confinado à cadeira',
    3: '3 · Anda ocasionalmente',
    4: '4 · Anda frequentemente',
  },
  bradenMobility: {
    1: '1 · Totalmente imóvel',
    2: '2 · Bastante limitada',
    3: '3 · Levemente limitada',
    4: '4 · Sem limitação',
  },
  bradenNutrition: {
    1: '1 · Muito pobre',
    2: '2 · Provavelmente inadequada',
    3: '3 · Adequada',
    4: '4 · Excelente',
  },
  bradenFriction: {
    1: '1 · Problema',
    2: '2 · Problema em potencial',
    3: '3 · Nenhum problema aparente',
  },
};

export const BRADEN_RISK_LABELS: Record<string, string> = {
  none: 'sem risco',
  mild: 'risco baixo',
  moderate: 'risco moderado',
  high: 'risco alto',
  very_high: 'risco muito alto',
};

/** RESVECH 2.0 (#962): texto de cada nota por item. */
export const RESVECH_OPTION_LABELS: Record<string, Record<number, string>> = {
  resvechDimension: {
    0: '0 · Cicatrizada (0 cm²)',
    1: '1 · Menos de 4 cm²',
    2: '2 · De 4 a menos de 16 cm²',
    3: '3 · De 16 a menos de 36 cm²',
    4: '4 · De 36 a menos de 64 cm²',
    5: '5 · De 64 a menos de 100 cm²',
    6: '6 · 100 cm² ou mais',
  },
  resvechDepth: {
    0: '0 · Pele íntegra, cicatrizada',
    1: '1 · Derme e epiderme',
    2: '2 · Tecido subcutâneo',
    3: '3 · Músculo',
    4: '4 · Osso ou tecidos anexos (tendão, ligamento, cartilagem)',
  },
  resvechEdges: {
    0: '0 · Sem bordas (cicatrizada)',
    1: '1 · Difusas',
    2: '2 · Delimitadas',
    3: '3 · Danificadas',
    4: '4 · Espessadas',
  },
  resvechTissue: {
    0: '0 · Cicatrizada',
    1: '1 · Tecido epitelial',
    2: '2 · Tecido de granulação',
    3: '3 · Esfacelo',
    4: '4 · Tecido necrótico',
  },
  // Chave é a opção gravada; o número do rótulo é a pontuação do instrumento (#1060).
  resvechExudate: {
    0: '3 · Seco',
    1: '0 · Úmido',
    2: '1 · Molhado',
    3: '2 · Saturado',
    4: '3 · Com vazamento',
  },
};

export const RESVECH_INFECTION_SIGN_LABELS: Record<string, string> = {
  increasing_pain: 'Dor que aumenta',
  periwound_erythema: 'Eritema perilesional',
  periwound_edema: 'Edema perilesional',
  increased_temperature: 'Aumento da temperatura',
  increasing_exudate: 'Exsudação que aumenta',
  purulent_exudate: 'Saída de pus',
  friable_tissue: 'Tecido friável ou que sangra fácil',
  stalled_wound: 'Ferida estagnada, sem progresso',
  biofilm_tissue: 'Tecido compatível com biofilme',
  odor: 'Odor',
  hypergranulation: 'Hipergranulação',
  increasing_size: 'Ferida que aumenta de tamanho',
  satellite_lesions: 'Lesões satélites',
  tissue_pallor: 'Palidez do tecido',
};

export const GASTROSTOMY_CATHETER_LABELS: Record<string, string> = {
  balloon_tube: 'Sonda com balão',
  low_profile: 'Botton (baixo perfil)',
  internal_bumper: 'Sonda com anteparo interno (PEG)',
};

export const CONDITION_KIND_LABELS: Record<string, string> = {
  stoma: 'Estomia',
  wound: 'Ferida',
};

/** Etiologia da ferida (#959). */
export const WOUND_ETIOLOGY_LABELS: Record<string, string> = {
  pressure_injury: 'Lesão por pressão',
  burn: 'Queimadura',
  dehiscence: 'Deiscência cirúrgica',
  malignant: 'Ferida neoplásica',
  radiodermatitis: 'Radiodermite',
  skin_tear: 'Lesão por fricção',
  incontinence_dermatitis: 'Dermatite associada à incontinência (DAI)',
  marsi: 'Lesão por adesivo médico (MARSI)',
  peristomal_dermatitis: 'Dermatite periestomal',
  kennedy_terminal: 'Úlcera terminal de Kennedy',
  venous: 'Úlcera venosa',
  arterial: 'Úlcera arterial',
  mixed: 'Úlcera mista',
  diabetic_foot: 'Pé diabético',
  other: 'Outra',
};

export const WOUND_CHRONICITY_LABELS: Record<string, string> = {
  acute: 'Aguda',
  chronic: 'Crônica',
};

/** Tempo de evolução legível: dias até 60, depois meses, depois anos. */
export function formatEvolutionTime(days: number | null): string | null {
  if (days == null) {
    return null;
  }
  if (days < 60) {
    return days === 1 ? '1 dia' : `${days} dias`;
  }
  if (days < 730) {
    return `${Math.floor(days / 30)} meses`;
  }
  return `${Math.floor(days / 365)} anos`;
}

/** Classificação própria de cada etiologia (#959), na avaliação. */
export const WOUND_CLASSIFICATION_LABELS: Record<string, string> = {
  stage_1: 'Estágio 1',
  stage_2: 'Estágio 2',
  stage_3: 'Estágio 3',
  stage_4: 'Estágio 4',
  unstageable: 'Não classificável',
  deep_tissue: 'Lesão tissular profunda',
  first_degree: '1º grau',
  superficial_second_degree: '2º grau superficial',
  deep_second_degree: '2º grau profundo',
  third_degree: '3º grau',
  grade_1: 'Grau 1',
  grade_2: 'Grau 2',
  grade_3: 'Grau 3',
  grade_4: 'Grau 4',
  grade_5: 'Grau 5',
  grade_6: 'Grau 6',
  type_1: 'Tipo 1 (sem perda de pele)',
  type_2: 'Tipo 2 (perda parcial do retalho)',
  type_3: 'Tipo 3 (perda total do retalho)',
  category_1a: '1A (eritema, sem sinal de infecção)',
  category_1b: '1B (eritema com sinal de infecção)',
  category_2a: '2A (perda de pele, sem sinal de infecção)',
  category_2b: '2B (perda de pele com sinal de infecção)',
  skin_stripping: 'Remoção da epiderme',
  tension_blister: 'Bolha por tensão',
  skin_tear: 'Lesão por fricção',
  irritant_dermatitis: 'Dermatite irritativa',
  allergic_dermatitis: 'Dermatite alérgica',
  maceration: 'Maceração',
  folliculitis: 'Foliculite',
  l1: 'L1',
  l2: 'L2',
  l3: 'L3',
  l4: 'L4',
  lx: 'LX',
};

/** Pele adjacente, de 10 a 20 cm da borda (#959). */
export const PERIWOUND_SKIN_LABELS: Record<string, string> = {
  intact: 'Íntegra',
  erythema: 'Hiperemiada',
  maceration: 'Macerada',
  edema: 'Edemaciada',
  induration: 'Endurecida',
  xerosis: 'Ressecada (xerose)',
  hyperkeratosis: 'Com hiperqueratose',
  eczema: 'Com eczema',
  hyperpigmentation: 'Hiperpigmentada (dermatite ocre)',
  excoriation: 'Escoriada',
};

/** Sinais de biofilme (#959): o primeiro é direto, os outros indiretos. */
export const BIOFILM_SIGN_LABELS: Record<string, string> = {
  visible_film: 'Película brilhante que volta após a limpeza',
  slough_reforms: 'Esfacelo que se refaz rápido',
  antimicrobial_failure: 'Sem resposta ao antimicrobiano',
  recurrent_infection: 'Infecção que volta após o tratamento',
  stalled_healing: 'Sem cicatrização apesar do cuidado ideal',
  excess_exudate: 'Exsudato em excesso persistente',
  chronic_inflammation: 'Inflamação crônica de baixo grau',
};

export const EXUDATE_LABELS: Record<string, string> = {
  none: 'Nenhum',
  low: 'Baixo',
  moderate: 'Moderado',
  high: 'Alto',
};

/** Tecido predominante (PUSH 3.0). Texto livre legado não está aqui: mostra-se como foi gravado. */
export const TISSUE_TYPE_LABELS: Record<string, string> = {
  closed: 'Fechado',
  epithelial: 'Epitelização',
  granulation: 'Granulação',
  slough: 'Esfacelo',
  necrotic: 'Necrose',
};

/** Rótulo do tecido; código desconhecido (texto livre legado) aparece como foi gravado. */
export function tissueTypeLabel(code: string): string {
  return TISSUE_TYPE_LABELS[code] ?? code;
}

export const INFECTION_LEVEL_LABELS: Record<string, string> = {
  none: 'Sem sinais de infecção',
  inflammation: 'Inflamação',
  local: 'Infecção local',
  spreading: 'Infecção com disseminação',
  systemic: 'Infecção sistêmica',
};

export const INFECTION_SIGN_LABELS: Record<string, string> = {
  erythema: 'Eritema',
  heat: 'Calor local',
  edema: 'Edema',
  increased_exudate: 'Aumento do exsudato',
  purulent_exudate: 'Exsudato purulento',
  malodor: 'Odor fétido',
  local_pain: 'Dor local nova ou aumentada',
  friable_granulation: 'Granulação friável',
  delayed_healing: 'Cicatrização estagnada',
  biofilm_suspected: 'Suspeita de biofilme',
  spreading_erythema: 'Eritema em expansão',
  lymphangitis: 'Linfangite',
  lymphadenopathy: 'Linfadenopatia',
  fever: 'Febre',
  malaise: 'Mal-estar',
  debris: 'Debris no leito',
  wound_enlargement: 'Aumento do tamanho',
  probes_to_bone: 'Toque ósseo (sonda chega ao osso)',
  satellite_breakdown: 'Novas áreas de ruptura (satélites)',
  lethargy: 'Letargia',
  appetite_loss: 'Perda do apetite',
};

export const WOUND_EDGE_LABELS: Record<string, string> = {
  attached: 'Aderidas',
  detached: 'Descoladas',
  rolled: 'Epíbole (enroladas)',
  macerated: 'Maceradas',
  undermined: 'Solapadas',
  hyperkeratotic: 'Hiperqueratósicas',
  epithelializing: 'Em epitelização',
};

export const EXUDATE_TYPE_LABELS: Record<string, string> = {
  serous: 'Seroso',
  serosanguineous: 'Serossanguinolento',
  sanguineous: 'Sanguinolento',
  purulent: 'Purulento',
};

export const FOLLOW_UP_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  done: 'Concluído',
  cancelled: 'Cancelado',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  insurance: 'Convênio',
  transfer: 'Transferência',
};

/**
 * Referência curta da fatura, igual na conclusão da consulta e na lista do
 * Faturamento, no formato dos demais documentos (`REC-…`, `REP-…`). É uma
 * referência interna, não número fiscal.
 */
export const invoiceReference = (invoiceId: string): string =>
  `FAT-${invoiceId.slice(0, 8).toUpperCase()}`;

export const CARE_PLAN_STATUS_LABELS: Record<CarePlanStatus, string> = {
  active: 'Ativo',
  resolved: 'Resolvido',
  cancelled: 'Cancelado',
};

export const CARE_PLAN_DIAGNOSIS_TYPE_LABELS: Record<
  CarePlanDiagnosisType,
  string
> = {
  real: 'Real',
  risco: 'Risco',
  'promocao-saude': 'Promoção da saúde',
  sindrome: 'Síndrome',
};

export const INTERVENTION_PRIORITY_LABELS: Record<
  InterventionPriority,
  string
> = {
  baixa: 'Baixa',
  media: 'Média',
  alta: 'Alta',
};

/** Código NANDA-I do diagnóstico no plano, ou "Sem código" no digitado à mão (#954). */
export const diagnosisCodeLabel = (code: string | null): string =>
  code ?? 'Sem código';

/** Frase PES legível: Problema relacionado a Etiologia, evidenciado por Sinais/sintomas. */
export function pesSentence(diagnosis: CarePlanDiagnosisDto): string {
  if (diagnosis.type === 'risco') {
    // Título da clínica já costuma vir como "Risco de …" (#954): não repete o prefixo.
    const problem = /^risco\b/i.test(diagnosis.diagnosisLabel)
      ? diagnosis.diagnosisLabel
      : `Risco de ${diagnosis.diagnosisLabel}`;
    return `${problem} relacionado a ${diagnosis.relatedFactors}`;
  }
  if (diagnosis.type === 'sindrome' && diagnosis.relatedFactors) {
    return `${diagnosis.diagnosisLabel} relacionado a ${diagnosis.relatedFactors}, evidenciado por ${diagnosis.definingCharacteristics}`;
  }
  if (diagnosis.type === 'promocao-saude' || diagnosis.type === 'sindrome') {
    return `${diagnosis.diagnosisLabel} evidenciado por ${diagnosis.definingCharacteristics}`;
  }
  return `${diagnosis.diagnosisLabel} relacionado a ${diagnosis.relatedFactors}, evidenciado por ${diagnosis.definingCharacteristics}`;
}

/** Rótulo de progresso de um resultado NOC — usa `attainment` para distinguir regressão de progresso. */
export function outcomeStatusLabel(outcome: {
  isAchieved: boolean | null;
  attainment: number | null;
}): string {
  if (outcome.isAchieved == null) {
    return 'Sem avaliação';
  }
  if (outcome.isAchieved) {
    return 'Meta atingida';
  }
  return (outcome.attainment ?? 0) < 0 ? 'Em regressão' : 'Em progresso';
}

/** Regra de repasse legível: "40% da sessão" ou "R$ 50,00 por sessão". */
export const formatCommissionRule = (
  rule:
    | { kind: 'percentage'; pct: number }
    | { kind: 'fixed'; centsPerSession: number }
    | null,
): string => {
  if (!rule) return '—';
  return rule.kind === 'fixed'
    ? `${formatCurrency(rule.centsPerSession)} por sessão`
    : `${rule.pct}% da sessão`;
};

/** "2026-08" → "Agosto de 2026" (REL-02) — só a 1ª letra maiúscula, mesma
 * correção de capitalização já usada em `/agenda`. */
export function monthLabelPtBr(month: string): string {
  const [year, monthNum] = month.split('-').map(Number);
  const raw = new Date(Date.UTC(year, monthNum - 1, 1)).toLocaleDateString(
    'pt-BR',
    {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    },
  );
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthNum] = month.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, monthNum - 1 + delta, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
}
