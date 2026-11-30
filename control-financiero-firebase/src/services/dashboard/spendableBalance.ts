import type { BudgetGroupProgress } from '@/services/budget/budgetMath';
import type { SummarySnapshot } from '@/types/summary';

export interface SpendableBalance {
  /** Movimientos: income - expense, without savings entries. */
  movementsBalance: number;
  /** Actual savings entries in this month, only from linked plan groups. */
  recordedSavings: number;
  /** Money not spent or set aside in linked savings goals. May be negative. */
  availableToSpend: number;
}

/**
 * Savings group percentages are goals, not real savings.
 * Only confirmed contributions in distinct linked savings plans reduce what
 * remains spendable; this never changes transactions or Firestore balances.
 *
 * Important: the app cannot identify a savings contribution also manually
 * entered as a transaction expense, so users must avoid recording one transfer
 * in both places. No speculative amount matching is done.
 */
export function calculateSpendableBalance(
  summary: Pick<SummarySnapshot, 'balance'>,
  progress: BudgetGroupProgress[],
): SpendableBalance {
  const seenPlans = new Set<string>();
  let recordedSavings = 0;
  for (const item of progress) {
    const planId = item.group.savingsPlanId;
    if (item.group.kind !== 'saving' || !planId || seenPlans.has(planId)) continue;
    seenPlans.add(planId);
    if (Number.isSafeInteger(item.actual) && item.actual > 0) recordedSavings += item.actual;
  }
  return {
    movementsBalance: summary.balance,
    recordedSavings,
    availableToSpend: summary.balance - recordedSavings,
  };
}
