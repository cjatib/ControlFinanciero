import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { toDate } from '@/lib/format';
import { useAuth } from './useAuth';
import type { BudgetGroup } from '@/types/budget';

interface SavingsSubscriptionsState {
  key: string;
  totals: Record<string, number>;
  loading: boolean;
  error: string | null;
}

export function useBudgetSavings(groups: BudgetGroup[], month: string) {
  const { user } = useAuth();
  const planIds = [...new Set(groups.filter((g) => g.kind === 'saving' && g.savingsPlanId)
    .map((g) => g.savingsPlanId))].sort().join(',');
  const queryKey = [user?.uid ?? '', month, planIds].join('|');
  const [state, setState] = useState<SavingsSubscriptionsState>({
    key: '', totals: {}, loading: true, error: null,
  });

  useEffect(() => {
    if (!user || !planIds) {
      setState({ key: queryKey, totals: {}, loading: false, error: null });
      return;
    }

    const ids = planIds.split(',');
    const received = new Set<string>();
    const amounts: Record<string, number> = {};
    let active = true;
    let failed = false;
    setState({ key: queryKey, totals: {}, loading: true, error: null });

    const unsubscribers = ids.map((planId) =>
      onSnapshot(
        collection(db, 'users', user.uid, 'savingsPlans', planId, 'entries'),
        (snapshot) => {
          if (!active) return;
          const amount = snapshot.docs.reduce((sum, entry) => {
            const data = entry.data();
            const date = toDate(data.entryDate);
            const matches = date &&
              date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') === month;
            return sum + (matches && typeof data.amount === 'number' ? data.amount : 0);
          }, 0);
          amounts[planId] = amount;
          received.add(planId);
          setState({
            key: queryKey,
            totals: { ...amounts },
            loading: !failed && received.size < ids.length,
            error: failed ? 'No fue posible consultar los aportes de uno o más planes de ahorro.' : null,
          });
        },
        () => {
          if (!active) return;
          failed = true;
          setState({
            key: queryKey,
            totals: { ...amounts },
            loading: false,
            error: 'No fue posible consultar los aportes de uno o más planes de ahorro.',
          });
        },
      ),
    );
    return () => {
      active = false;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [user, planIds, month, queryKey]);

  // During a month/plan change, never show old savings against a new balance.
  const current = state.key === queryKey;
  return {
    totals: current ? state.totals : {},
    loading: current ? state.loading : Boolean(user && planIds),
    error: current ? state.error : null,
  };
}
