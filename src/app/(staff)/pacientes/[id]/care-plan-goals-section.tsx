'use client';

import {
  Button,
  Input,
  RadioGroup,
  RadioGroupItem,
} from '@still-void/ui/react';
import { useToast } from '@still-void/ui/react/client';
import { useState } from 'react';
import { EmptyState, ErrorAlert } from '@/components/feedback';
import { Modal } from '@/components/modal';
import { SafeForm } from '@/components/safe-form';
import { StatusBadge } from '@/components/status-badge';
import {
  AREA_GOAL_DEFAULT_PERCENT,
  CARE_PLAN_GOAL_LEVELS,
  CARE_PLAN_GOAL_TEXT_MAX,
  type CarePlanGoalKind,
  type CarePlanGoalLevel,
  goalLevelForDeadline,
  isDateKey,
  suggestedGoalDraft,
} from '@/domain/clinical/care-plan-goal';
import { unwrapAction } from '@/lib/action-result';
import {
  CARE_PLAN_GOAL_LEVEL_LABELS,
  CARE_PLAN_GOAL_STATUS_BADGE,
  CARE_PLAN_GOAL_STATUS_LABELS,
  goalAreaSummary,
} from '@/lib/care-plan-goal-labels';
import type { CarePlanGoalDto } from '@/lib/dto';
import { formatCivilDate } from '@/lib/format';
import { useApiQuery } from '@/lib/use-api-query';
import {
  addCarePlanGoal,
  setCarePlanGoalAchieved,
} from './actions/plano-cuidados';

/**
 * Metas do plano (#966, PRO-RN-56): nível com prazo de referência; a meta livre é marcada como
 * atingida no retorno e a meta de área se confere pela avaliação mais recente da ferida.
 */
export function CarePlanGoalsSection({
  planId,
  isActive,
  hasCondition,
}: {
  planId: string;
  isActive: boolean;
  hasCondition: boolean;
}) {
  const {
    data: goals,
    error,
    refresh,
  } = useApiQuery<CarePlanGoalDto[]>(`/api/care-plans/${planId}/goals`);
  const [adding, setAdding] = useState(false);

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h4 className="font-semibold text-ink text-sm">Metas</h4>
        {isActive && (
          <Button
            type="button"
            onClick={() => setAdding(true)}
            variant="link"
            className="h-auto p-0 text-accent-ink"
          >
            + Meta
          </Button>
        )}
      </div>
      {error && <ErrorAlert message={error} />}
      {goals && goals.length === 0 && (
        <EmptyState message="Nenhuma meta definida." />
      )}
      {goals && goals.length > 0 && (
        <ul className="flex flex-col gap-2">
          {goals.map((goal) => (
            <GoalItem
              key={goal.id}
              goal={goal}
              planId={planId}
              isActive={isActive}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}
      {adding && (
        <Modal title="Nova meta" onClose={() => setAdding(false)}>
          <AddGoalForm
            planId={planId}
            hasCondition={hasCondition}
            onSaved={() => {
              setAdding(false);
              refresh();
            }}
          />
        </Modal>
      )}
    </section>
  );
}

function GoalItem({
  goal,
  planId,
  isActive,
  onChanged,
}: {
  goal: CarePlanGoalDto;
  planId: string;
  isActive: boolean;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const achieved = goal.achievedAt !== null;

  const toggle = async () => {
    setSaving(true);
    try {
      await unwrapAction(
        setCarePlanGoalAchieved({
          id: planId,
          goalId: goal.id,
          achieved: !achieved,
        }),
      );
      onChanged();
    } catch (err) {
      toast({
        description:
          err instanceof Error ? err.message : 'Erro ao atualizar a meta',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <li
      data-goal-status={goal.status}
      className="flex flex-col gap-2 rounded-lg bg-bg p-3 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-ink text-xs">
          {CARE_PLAN_GOAL_LEVEL_LABELS[goal.level]}
        </span>
        <StatusBadge
          status={CARE_PLAN_GOAL_STATUS_BADGE[goal.status]}
          label={CARE_PLAN_GOAL_STATUS_LABELS[goal.status]}
        />
      </div>
      {goal.description && <p>{goal.description}</p>}
      {goal.area && <p>{goalAreaSummary(goal.area)}</p>}
      <p className="text-ink-3 text-xs">
        Prazo: {formatCivilDate(goal.deadline)}
      </p>
      {isActive && goal.kind === 'livre' && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => void toggle()}
          className="min-h-11 self-start"
        >
          {achieved ? 'Reabrir meta' : 'Marcar como atingida'}
        </Button>
      )}
    </li>
  );
}

function KindRadios({
  kind,
  hasCondition,
  onChange,
}: {
  kind: CarePlanGoalKind;
  hasCondition: boolean;
  onChange: (kind: CarePlanGoalKind) => void;
}) {
  if (!hasCondition) return null;
  return (
    <RadioGroup legend="Tipo de meta" name="goal-kind" orientation="horizontal">
      <RadioGroupItem
        value="livre"
        checked={kind === 'livre'}
        onChange={() => onChange('livre')}
      >
        Meta escrita
      </RadioGroupItem>
      <RadioGroupItem
        value="area"
        checked={kind === 'area'}
        onChange={() => onChange('area')}
      >
        Reduzir a área da ferida
      </RadioGroupItem>
    </RadioGroup>
  );
}

function LevelRadios({
  level,
  onChange,
}: {
  level: CarePlanGoalLevel;
  onChange: (level: CarePlanGoalLevel) => void;
}) {
  return (
    <RadioGroup legend="Nível" name="goal-level">
      {CARE_PLAN_GOAL_LEVELS.map((option) => (
        <RadioGroupItem
          key={option}
          value={option}
          checked={level === option}
          onChange={() => onChange(option)}
        >
          {CARE_PLAN_GOAL_LEVEL_LABELS[option]}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  );
}

export function AddGoalForm({
  planId,
  hasCondition,
  onSaved,
}: {
  planId: string;
  hasCondition: boolean;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [initial] = useState(() =>
    suggestedGoalDraft('livre', null, new Date()),
  );
  const [level, setLevel] = useState<CarePlanGoalLevel>(initial.level);
  const [kind, setKind] = useState<CarePlanGoalKind>('livre');
  const [description, setDescription] = useState('');
  const [percent, setPercent] = useState(String(AREA_GOAL_DEFAULT_PERCENT));
  const [deadline, setDeadline] = useState(initial.deadline);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Trocar o tipo volta ao padrão dele; trocar o nível sugere o prazo de referência (#1082).
  const choose = (
    nextKind: CarePlanGoalKind,
    nextLevel: CarePlanGoalLevel | null,
  ) => {
    const draft = suggestedGoalDraft(nextKind, nextLevel, new Date());
    setKind(nextKind);
    setLevel(draft.level);
    setDeadline(draft.deadline);
  };

  // Na meta de área, o nível acompanha o prazo digitado (#1082).
  const changeDeadline = (value: string) => {
    setDeadline(value);
    if (kind === 'area' && isDateKey(value)) {
      setLevel(goalLevelForDeadline(value, new Date()));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await unwrapAction(
        addCarePlanGoal({
          id: planId,
          body: {
            level,
            kind,
            description: description.trim() || null,
            deadline,
            ...(kind === 'area' ? { reductionPercent: Number(percent) } : {}),
          },
        }),
      );
      toast({ description: 'Meta adicionada', variant: 'success' });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar a meta');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeForm onSubmit={handleSubmit} className="flex flex-col gap-3">
      {error && <ErrorAlert message={error} />}
      <KindRadios
        kind={kind}
        hasCondition={hasCondition}
        onChange={(next) => choose(next, null)}
      />
      <LevelRadios level={level} onChange={(next) => choose(kind, next)} />
      <label className="font-medium text-sm">
        {kind === 'area' ? 'Observação (opcional)' : 'Meta'}
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required={kind === 'livre'}
          maxLength={CARE_PLAN_GOAL_TEXT_MAX}
          placeholder="Ex.: zero vazamento entre as trocas"
          className="mt-1"
        />
      </label>
      {kind === 'area' && (
        <label className="font-medium text-sm">
          Reduzir a área em (%)
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            required
            className="mt-1"
          />
          <span className="mt-1 block font-normal text-ink-3 text-xs">
            Parte da última medida da ferida. O alvo é calculado ao salvar.
          </span>
        </label>
      )}
      <label className="font-medium text-sm">
        Prazo
        <Input
          type="date"
          value={deadline}
          onChange={(e) => changeDeadline(e.target.value)}
          required
          className="mt-1"
        />
      </label>
      <Button type="submit" disabled={saving} variant="accent" className="mt-1">
        {saving ? 'Salvando…' : 'Salvar meta'}
      </Button>
    </SafeForm>
  );
}
