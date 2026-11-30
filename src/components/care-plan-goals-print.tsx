import {
  CARE_PLAN_GOAL_LEVEL_LABELS,
  CARE_PLAN_GOAL_STATUS_LABELS,
  goalAreaSummary,
} from '@/lib/care-plan-goal-labels';
import type { CarePlanGoalDto } from '@/lib/dto';
import { formatCivilDate } from '@/lib/format';

/** Metas no plano impresso (#966, PRO-RN-56): nível, meta, prazo e situação. Some sem metas. */
export function CarePlanGoalsPrint({ goals }: { goals: CarePlanGoalDto[] }) {
  if (goals.length === 0) return null;
  return (
    <section data-goals className="mb-4">
      <h3 className="mb-2 font-semibold">Metas</h3>
      <ul className="list-disc pl-5">
        {goals.map((goal) => (
          <li key={goal.id} className="mb-1">
            <strong>{CARE_PLAN_GOAL_LEVEL_LABELS[goal.level]}:</strong>{' '}
            {[goal.description, goal.area ? goalAreaSummary(goal.area) : null]
              .filter(Boolean)
              .join(' · ')}{' '}
            (prazo {formatCivilDate(goal.deadline)};{' '}
            {CARE_PLAN_GOAL_STATUS_LABELS[goal.status].toLowerCase()})
          </li>
        ))}
      </ul>
    </section>
  );
}
