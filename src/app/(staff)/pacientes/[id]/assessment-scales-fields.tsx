import { Checkbox, NativeSelect } from '@still-void/ui/react';
import {
  BRADEN_ITEMS,
  bradenRisk,
  bradenScore,
  RESVECH_ITEMS,
  resvechScore,
  type WoundScalesProps,
} from '@/domain/clinical/wound-scales';
import {
  BRADEN_OPTION_LABELS,
  BRADEN_RISK_LABELS,
  RESVECH_INFECTION_SIGN_LABELS,
  RESVECH_OPTION_LABELS,
} from '@/lib/format';

/** Itens da Braden e da RESVECH 2.0 no formulário (#962). Texto vazio é item sem resposta. */
export interface ScalesValues {
  bradenSensory: string;
  bradenMoisture: string;
  bradenActivity: string;
  bradenMobility: string;
  bradenNutrition: string;
  bradenFriction: string;
  resvechDimension: string;
  resvechDepth: string;
  resvechEdges: string;
  resvechTissue: string;
  resvechExudate: string;
  resvechInfectionSigns: string[];
}

export const EMPTY_SCALES: ScalesValues = {
  bradenSensory: '',
  bradenMoisture: '',
  bradenActivity: '',
  bradenMobility: '',
  bradenNutrition: '',
  bradenFriction: '',
  resvechDimension: '',
  resvechDepth: '',
  resvechEdges: '',
  resvechTissue: '',
  resvechExudate: '',
  resvechInfectionSigns: [],
};

type ItemKey = Exclude<keyof ScalesValues, 'resvechInfectionSigns'>;

function toProps(values: ScalesValues): WoundScalesProps {
  const items = (Object.keys(EMPTY_SCALES) as (keyof ScalesValues)[])
    .filter((key): key is ItemKey => key !== 'resvechInfectionSigns')
    .filter((key) => values[key] !== '')
    .map((key) => [key, Number(values[key])]);
  const signs = values.resvechInfectionSigns;
  return {
    ...Object.fromEntries(items),
    ...(signs.length > 0 ? { resvechInfectionSigns: signs.join(',') } : {}),
  };
}

/** Corpo enviado ao servidor, só com o que foi preenchido. */
export const toScalesPayload = toProps;

interface FieldsProps {
  values: ScalesValues;
  onChange: (patch: Partial<ScalesValues>) => void;
}

function ItemSelect({
  label,
  field,
  options,
  values,
  onChange,
}: FieldsProps & {
  label: string;
  field: ItemKey;
  options: Record<number, string>;
}) {
  return (
    <label className="font-medium text-sm">
      {label}
      <NativeSelect
        value={values[field]}
        onChange={(e) => onChange({ [field]: e.target.value })}
        className="mt-1"
      >
        <option value="">—</option>
        {Object.entries(options).map(([score, text]) => (
          <option key={score} value={score}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

/**
 * Rótulos da RESVECH no formulário que não repetem os da avaliação da ferida (Profundidade, Exsudato, Bordas):
 * dois campos com o mesmo rótulo na mesma tela confundem quem preenche e o leitor de tela.
 */
const RESVECH_FORM_LABELS: Partial<Record<ItemKey, string>> = {
  resvechDepth: 'Tecidos atingidos (profundidade)',
  resvechEdges: 'Bordas da lesão',
  resvechExudate: 'Exsudação (quantidade)',
};

const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-2';
const LEGEND = 'px-1 font-semibold text-ink-3 text-xs uppercase';

function BradenFields(props: FieldsProps) {
  const score = bradenScore(toProps(props.values));
  const risk = bradenRisk(score);
  const highRisk = risk === 'high' || risk === 'very_high';
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className={LEGEND}>Escala de Braden</legend>
      <div className={GRID}>
        {BRADEN_ITEMS.map(([key, label]) => (
          <ItemSelect
            key={key}
            {...props}
            label={label}
            field={key}
            options={BRADEN_OPTION_LABELS[key]}
          />
        ))}
      </div>
      <p
        aria-live="polite"
        className={`mt-3 text-sm ${highRisk ? 'font-semibold text-danger' : 'text-ink-3'}`}
      >
        {score == null
          ? 'Braden: preencha os seis itens para ver o escore.'
          : `Braden ${score}: ${risk ? BRADEN_RISK_LABELS[risk] : ''}`}
      </p>
    </fieldset>
  );
}

function ResvechFields(props: FieldsProps) {
  const { values, onChange } = props;
  const score = resvechScore(toProps(values));
  const selected = values.resvechInfectionSigns;
  const toggle = (code: string) =>
    onChange({
      resvechInfectionSigns: selected.includes(code)
        ? selected.filter((item) => item !== code)
        : [...selected, code],
    });
  return (
    <fieldset className="rounded-lg border border-border p-3">
      <legend className={LEGEND}>RESVECH 2.0</legend>
      <div className={GRID}>
        {RESVECH_ITEMS.map(([key, label]) => (
          <ItemSelect
            key={key}
            {...props}
            label={RESVECH_FORM_LABELS[key] ?? label}
            field={key}
            options={RESVECH_OPTION_LABELS[key]}
          />
        ))}
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1 font-medium text-sm">
          Sinais de infecção e inflamação (1 ponto cada)
        </legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {Object.entries(RESVECH_INFECTION_SIGN_LABELS).map(([code, text]) => (
            <label key={code} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={selected.includes(code)}
                onChange={() => toggle(code)}
              />
              {text}
            </label>
          ))}
        </div>
      </fieldset>
      <p aria-live="polite" className="mt-3 text-ink-3 text-sm">
        {score == null
          ? 'RESVECH: preencha os cinco itens para ver o escore.'
          : `RESVECH ${score} de 35 (0 é a ferida cicatrizada)`}
      </p>
    </fieldset>
  );
}

/** Braden para ferida e estomia; RESVECH só na ferida. Todos os itens são opcionais. */
export function AssessmentScalesFields({
  kind,
  ...props
}: FieldsProps & { kind: string }) {
  return (
    <>
      {kind === 'wound' ? <ResvechFields {...props} /> : null}
      <BradenFields {...props} />
    </>
  );
}
