'use client';

import {
  Button,
  Checkbox,
  Input,
  NativeSelect,
  Textarea,
} from '@still-void/ui/react';
import {
  DRESSING_ITEM_ROLE_LABELS,
  DRESSING_ITEM_ROLES,
  type DressingItemRole,
  LASER_REGION_LABELS,
  LASER_REGIONS,
  type LaserRegionKey,
} from '@/domain/clinical/dressing-record';
import {
  DRESSING_TEXT_FIELDS,
  type DressingForm,
  type DressingItemForm,
  type LaserRegionForm,
  suppliesForRole,
} from '@/lib/dressing-form';
import type {
  ConditionDto,
  DressingAppointmentOptionDto,
  DressingSupplyOptionDto,
} from '@/lib/dto';
import { formatDateTime } from '@/lib/format';

type Update = (change: (form: DressingForm) => DressingForm) => void;

interface DressingFormFieldsProps {
  form: DressingForm;
  update: Update;
  appointments: DressingAppointmentOptionDto[];
  conditions: ConditionDto[];
  supplies: DressingSupplyOptionDto[];
}

/** Campos do curativo em etapas (#963, T4b), na ordem em que o curativo é feito. */
export function DressingFormFields(props: DressingFormFieldsProps) {
  const { form, update } = props;
  return (
    <>
      <ContextFields {...props} />
      <PainField
        label="Dor antes (0 a 10)"
        value={form.painBefore}
        onChange={(value) => update((f) => ({ ...f, painBefore: value }))}
      />
      <div className="grid gap-3 md:grid-cols-2">
        {DRESSING_TEXT_FIELDS.map((field) => (
          <label key={field.key} className="font-medium text-sm">
            {field.label}
            {field.key === 'primaryCover' && ' *'}
            <Textarea
              rows={2}
              required={field.key === 'primaryCover'}
              value={form.texts[field.key]}
              onChange={(e) =>
                update((f) => ({
                  ...f,
                  texts: { ...f.texts, [field.key]: e.target.value },
                }))
              }
              className="mt-1 w-full"
            />
          </label>
        ))}
      </div>
      <LaserFields form={form} update={update} />
      <ItemsFields
        items={form.items}
        supplies={props.supplies}
        update={update}
      />
      <PainField
        label="Dor depois (0 a 10)"
        value={form.painAfter}
        onChange={(value) => update((f) => ({ ...f, painAfter: value }))}
      />
      <label className="font-medium text-sm">
        Próxima troca *
        <Input
          required
          type="date"
          value={form.nextChangeOn}
          onChange={(e) =>
            update((f) => ({ ...f, nextChangeOn: e.target.value }))
          }
          className="mt-1"
        />
      </label>
    </>
  );
}

function ContextFields({
  form,
  update,
  appointments,
  conditions,
}: DressingFormFieldsProps) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <label className="font-medium text-sm">
        Consulta *
        <NativeSelect
          required
          value={form.appointmentId}
          onChange={(e) =>
            update((f) => ({ ...f, appointmentId: e.target.value }))
          }
          className="mt-1"
        >
          <option value="">Escolha a consulta</option>
          {appointments.map((appointment) => (
            <option key={appointment.id} value={appointment.id}>
              {formatDateTime(appointment.startsAt)} · {appointment.procedure}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="font-medium text-sm">
        Ferida ou estomia
        <NativeSelect
          value={form.conditionId}
          onChange={(e) =>
            update((f) => ({ ...f, conditionId: e.target.value }))
          }
          className="mt-1"
        >
          <option value="">Sem vincular</option>
          {conditions.map((condition) => (
            <option key={condition.id} value={condition.id}>
              {condition.title}
            </option>
          ))}
        </NativeSelect>
      </label>
    </div>
  );
}

function PainField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="font-medium text-sm md:max-w-48">
      {label}
      <Input
        type="number"
        min="0"
        max="10"
        step="1"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1"
      />
    </label>
  );
}

const LASER_FIELDS: { key: keyof LaserRegionForm; label: string }[] = [
  { key: 'wavelengthNm', label: 'Comprimento de onda (nm)' },
  { key: 'joulesPerPoint', label: 'Energia por ponto (J)' },
  { key: 'points', label: 'Pontos' },
];

function LaserFields({ form, update }: { form: DressingForm; update: Update }) {
  const setRegion = (
    region: LaserRegionKey,
    key: keyof LaserRegionForm,
    value: string,
  ) =>
    update((f) => ({
      ...f,
      laser: { ...f.laser, [region]: { ...f.laser[region], [key]: value } },
    }));
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <legend className="px-1 font-semibold text-sm">Laser</legend>
      {LASER_REGIONS.map((region) => (
        <div key={region} className="grid gap-2 sm:grid-cols-3">
          <p className="font-medium text-sm sm:col-span-3">
            {LASER_REGION_LABELS[region]}
          </p>
          {LASER_FIELDS.map((field) => (
            <label key={field.key} className="text-ink-2 text-sm">
              {field.label}
              <Input
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                aria-label={`${LASER_REGION_LABELS[region]}: ${field.label}`}
                value={form.laser[region][field.key]}
                onChange={(e) => setRegion(region, field.key, e.target.value)}
                className="mt-1"
              />
            </label>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={form.pdt}
            onChange={(e) => update((f) => ({ ...f, pdt: e.target.checked }))}
          />
          PDT
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={form.ilib}
            onChange={(e) => update((f) => ({ ...f, ilib: e.target.checked }))}
          />
          ILIB
        </label>
      </div>
    </fieldset>
  );
}

function ItemsFields({
  items,
  supplies,
  update,
}: {
  items: DressingItemForm[];
  supplies: DressingSupplyOptionDto[];
  update: Update;
}) {
  const setItem = (index: number, change: Partial<DressingItemForm>) =>
    update((f) => ({
      ...f,
      items: f.items.map((item, i) =>
        i === index ? { ...item, ...change } : item,
      ),
    }));
  const addItem = () =>
    update((f) => ({
      ...f,
      items: [...f.items, { role: 'solucao', supplyId: '', quantity: '1' }],
    }));
  const removeItem = (index: number) =>
    update((f) => ({ ...f, items: f.items.filter((_, i) => i !== index) }));
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <legend className="px-1 font-semibold text-sm">
        Insumos usados (saem do estoque)
      </legend>
      {items.length === 0 && (
        <p className="text-ink-3 text-sm">Nenhum insumo adicionado.</p>
      )}
      {items.map((item, index) => (
        <ItemRow
          // biome-ignore lint/suspicious/noArrayIndexKey: linhas sem id; a ordem é a do formulário e só muda ao remover.
          key={index}
          index={index}
          item={item}
          supplies={supplies}
          onChange={(change) => setItem(index, change)}
          onRemove={() => removeItem(index)}
        />
      ))}
      <Button
        type="button"
        variant="secondary"
        onClick={addItem}
        className="self-start"
      >
        + Insumo
      </Button>
    </fieldset>
  );
}

function ItemRow({
  index,
  item,
  supplies,
  onChange,
  onRemove,
}: {
  index: number;
  item: DressingItemForm;
  supplies: DressingSupplyOptionDto[];
  onChange: (change: Partial<DressingItemForm>) => void;
  onRemove: () => void;
}) {
  const position = index + 1;
  return (
    <div className="grid items-end gap-2 sm:grid-cols-[1fr_2fr_6rem_auto]">
      <label className="text-ink-2 text-sm">
        Etapa
        <NativeSelect
          aria-label={`Etapa do insumo ${position}`}
          value={item.role}
          onChange={(e) =>
            onChange({ role: e.target.value as DressingItemRole })
          }
          className="mt-1"
        >
          {DRESSING_ITEM_ROLES.map((role) => (
            <option key={role} value={role}>
              {DRESSING_ITEM_ROLE_LABELS[role]}
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="text-ink-2 text-sm">
        Insumo
        <NativeSelect
          aria-label={`Insumo ${position}`}
          value={item.supplyId}
          onChange={(e) => onChange({ supplyId: e.target.value })}
          className="mt-1"
        >
          <option value="">Escolha o insumo</option>
          {suppliesForRole(supplies, item.role).map((supply) => (
            <option key={supply.id} value={supply.id}>
              {supply.name} ({supply.unit})
            </option>
          ))}
        </NativeSelect>
      </label>
      <label className="text-ink-2 text-sm">
        Quantidade
        <Input
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          aria-label={`Quantidade do insumo ${position}`}
          value={item.quantity}
          onChange={(e) => onChange({ quantity: e.target.value })}
          className="mt-1"
        />
      </label>
      <Button
        type="button"
        variant="ghost"
        onClick={onRemove}
        aria-label={`Remover insumo ${position}`}
      >
        Remover
      </Button>
    </div>
  );
}
