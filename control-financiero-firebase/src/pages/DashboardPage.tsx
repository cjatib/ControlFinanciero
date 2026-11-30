import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BudgetDistributionSummary } from '@/components/dashboard/BudgetDistributionSummary';
import { CompactMovementList } from '@/components/dashboard/CompactMovementList';
import { FinancialInsights } from '@/components/FinancialInsights';
import { Card } from '@/components/ui/Card';
import { Loader } from '@/components/ui/Loader';
import { useAuth } from '@/hooks/useAuth';
import { useBudgetSavings } from '@/hooks/useBudgetSavings';
import { useCategories } from '@/hooks/useCategories';
import { useMonthlyBudgets } from '@/hooks/useMonthlyBudgets';
import { useTransactions } from '@/hooks/useTransactions';
import { formatCurrency } from '@/lib/format';
import { calculateBudgetProgress } from '@/services/budget/budgetMath';
import { calculateSpendableBalance } from '@/services/dashboard/spendableBalance';
import { previousMonth } from '@/services/analytics/financialAnalytics';
import { resolveMonthlyBudget } from '@/services/budget/resolveMonthlyBudget';
import { resolveBudgetIncome } from '@/services/budget/resolveBudgetIncome';
import type { ResolvedBudgetIncome } from '@/services/budget/resolveBudgetIncome';
import { calculateSummary, filterTransactionsByMonth, getCurrentMonthValue } from '@/services/summary/summaryService';
import type { BudgetGroup } from '@/types/budget';

function MonthPicker({ month, onChange }: { month: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-[#292c36] px-3 py-2 text-sm text-slate-200">
      <span className="sr-only">Mes del dashboard</span>
      <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5 shrink-0 text-accent" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18" />
      </svg>
      <input type="month" value={month} onChange={(event) => onChange(event.target.value)}
        className="min-w-0 max-w-full bg-transparent text-sm font-semibold text-ink outline-none" />
    </label>
  );
}

function EmptyBudgetCard({
  income, month, currency,
}: {
  income: ResolvedBudgetIncome;
  month: string;
  currency: 'CLP';
}) {
  const historical = month < getCurrentMonthValue();
  const registeredSalary = income.source === 'historical_salary' || income.source === 'monthly_salary';
  return (
    <Card className="space-y-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-ink">
            {historical ? 'Sin distribución histórica' : 'Distribución del sueldo'}
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {historical
              ? 'No existe un plan guardado para este mes ni uno anterior. Los porcentajes creados después no se aplican retroactivamente.'
              : 'Todavía no hay un plan de distribución para este mes. Configúralo para medir tus gastos y objetivos.'}
          </p>
        </div>
        <span className="rounded-2xl bg-accent/15 p-3 text-2xl" aria-hidden="true">📊</span>
      </div>
      {registeredSalary && income.amount !== null ? (
        <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-3">
          <p className="text-xs font-semibold text-emerald-300">Sueldo registrado en Movimientos · {month}</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{formatCurrency(income.amount, currency)}</p>
        </div>
      ) : income.amount !== null ? (
        <div className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-3">
          <p className="text-xs font-semibold text-amber-200">Sueldo base provisional · {month}</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{formatCurrency(income.amount, currency)}</p>
        </div>
      ) : (
        <p className="text-sm text-slate-400">No hay un sueldo registrado para este mes.</p>
      )}
      {historical ? (
        <Link to="/history" className="flex min-h-12 items-center justify-center rounded-2xl border border-white/15 bg-white/5 px-4 text-sm font-bold text-slate-100">
          Ver movimientos históricos
        </Link>
      ) : (
        <Link to={'/plan?month=' + month} className="flex min-h-12 items-center justify-center rounded-2xl bg-accent px-4 text-sm font-extrabold text-slate-950">
          Configurar mi plan
        </Link>
      )}
    </Card>
  );
}

export function DashboardPage() {
  const { profile } = useAuth();
  const { transactions, loading: transactionsLoading, error: transactionsError } = useTransactions();
  const { categories } = useCategories();
  const { budgets, loading: budgetLoading, error: budgetError } = useMonthlyBudgets();
  const [month, setMonth] = useState(getCurrentMonthValue());
  const { budget, sourceMonth, inherited } = resolveMonthlyBudget(budgets, month);
  const budgetIncome = resolveBudgetIncome({ month, budget, transactions, categories });
  // Recalculate only in memory: never mutate inherited or saved Firestore snapshots.
  const effectiveBudget = budget && budgetIncome.amount !== null
    ? { ...budget, incomeAmount: budgetIncome.amount }
    : budget;
  const groups: BudgetGroup[] = budget?.groups ?? [];
  const { totals: savingsTotals, loading: savingsLoading, error: savingsError } = useBudgetSavings(groups, month);

  if (transactionsLoading || budgetLoading || savingsLoading) {
    return <Loader label="Preparando tu resumen financiero..." />;
  }

  const monthTransactions = filterTransactionsByMonth(transactions, month);
  const precedingMonth = previousMonth(month);
  const precedingMonthTransactions = precedingMonth ? filterTransactionsByMonth(transactions, precedingMonth) : [];
  const summary = calculateSummary(monthTransactions);
  const currency = profile?.currency ?? 'CLP';
  const progress = effectiveBudget ? calculateBudgetProgress(effectiveBudget, monthTransactions, savingsTotals) : [];
  const spendable = calculateSpendableBalance(summary, progress);
  const committedAmount = summary.totalExpense + spendable.recordedSavings;
  const committedPercentage = summary.totalIncome > 0
    ? Math.round(committedAmount / summary.totalIncome * 100)
    : 0;
  const linkedCategoryIds = new Set(groups.filter((group) => group.kind === 'expense').flatMap((group) => group.categoryIds));
  const unassignedExpenseAmount = monthTransactions
    .filter((tx) => tx.type === 'expense' && !linkedCategoryIds.has(tx.categoryId))
    .reduce((sum, tx) => sum + tx.amount, 0);
  const monthLabel = /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric' })
      .format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1))
    : month;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-accent">Inicio</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink">Mi resumen financiero</h1>
        </div>
        <MonthPicker month={month} onChange={setMonth} />
      </div>
      <p className="text-sm text-slate-400">Movimientos y objetivos de {monthLabel}.</p>

      {transactionsError || budgetError || savingsError ? (
        <Card className="space-y-1 p-4 text-sm text-rose-200" role="alert">
          {transactionsError ? <p>No se pudo leer el historial: {transactionsError}</p> : null}
          {budgetError ? <p>No se pudieron consultar los presupuestos: {budgetError}. Revisa las reglas de Firestore.</p> : null}
          {savingsError ? <p>{savingsError}</p> : null}
        </Card>
      ) : null}

      <Card className="overflow-hidden border-0 bg-[#B7C6FA] p-5 text-[#24365f] sm:p-7">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#344b83] px-4 py-2 text-xs font-bold text-[#e9efff]">Disponible para gastar</span>
          <span className="rounded-full bg-[#344b83] px-3 py-2 text-xs font-bold text-[#e9efff]">CLP</span>
        </div>
        <p className="mt-9 break-words text-4xl font-extrabold tracking-tight sm:text-5xl" aria-label="Disponible para gastar">
          {savingsError ? 'No disponible' : formatCurrency(spendable.availableToSpend, currency)}
        </p>
        <div className="mt-5 space-y-2 rounded-2xl bg-[#6883bf]/15 px-3 py-3 text-sm font-semibold text-[#344b83]">
          <div className="flex items-center justify-between gap-3">
            <span>Saldo de movimientos</span>
            <span className="tabular-nums">{formatCurrency(spendable.movementsBalance, currency)}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Aportes de ahorro vinculados</span>
            <span className="tabular-nums">
              {savingsError ? 'Sin datos' : '−' + formatCurrency(spendable.recordedSavings, currency)}
            </span>
          </div>
        </div>
        {summary.totalIncome > 0 && !savingsError ? (
          <div className="mt-5 space-y-2">
            <div className="flex justify-between gap-3 text-xs font-semibold text-[#344b83]">
              <span>Ingresos destinados a gastos y ahorro</span>
              <span>{committedPercentage}%</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-[#6883bf]/20" role="progressbar"
              aria-label="Porcentaje de ingresos destinados a gastos y ahorro"
              aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={Math.max(0, Math.min(100, committedPercentage))}>
              <div className="h-full rounded-full bg-[#4665a8]" style={{
                width: String(Math.max(0, Math.min(100, committedPercentage))) + '%' }} />
            </div>
          </div>
        ) : null}
        <p className="mt-3 text-xs leading-5 text-[#344b83]">
          {savingsError
            ? 'No se pudo calcular el disponible porque faltan aportes de ahorro. Revisa la conexión antes de usar este importe.'
            : 'Ingresos menos gastos y aportes reales a ahorros vinculados del mes. No es un saldo bancario; evita registrar el mismo ahorro también como gasto.'}
        </p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card className="space-y-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B7C6FA]/15 text-xl text-[#B7C6FA]" aria-hidden="true">↗</span>
          <p className="text-sm text-slate-300">Ingresos</p>
          <p className="break-words text-xl font-extrabold tracking-tight text-[#B7C6FA]">{formatCurrency(summary.totalIncome, currency)}</p>
        </Card>
        <Card className="space-y-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4AEA7]/15 text-xl text-[#F4AEA7]" aria-hidden="true">↘</span>
          <p className="text-sm text-slate-300">Gastos</p>
          <p className="break-words text-xl font-extrabold tracking-tight text-[#F4AEA7]">{formatCurrency(summary.totalExpense, currency)}</p>
        </Card>
      </div>

      {budget ? (
        <>
          <BudgetDistributionSummary
            currency={currency}
            incomeAmount={effectiveBudget?.incomeAmount ?? budget.incomeAmount}
            budgetIncome={budgetIncome}
            inherited={inherited}
            month={month}
            progress={progress}
            sourceMonth={sourceMonth}
          />
          {unassignedExpenseAmount > 0 ? (
            <Card className="space-y-2 p-4">
              <p className="text-sm font-bold text-amber-100">Gastos sin asignar a grupos</p>
              <p className="text-xl font-extrabold">{formatCurrency(unassignedExpenseAmount, currency)}</p>
              <p className="text-xs text-slate-400">Estos gastos sí están incluidos en tu saldo, pero no en las barras de los grupos. <Link to={"/plan?month=" + month} className="font-bold text-accent">Revisar categorías</Link></p>
            </Card>
          ) : null}
        </>
      ) : <EmptyBudgetCard income={budgetIncome} month={month} currency={currency} />}

      <FinancialInsights
        currency={currency}
        month={month}
        transactions={monthTransactions}
        previousTransactions={precedingMonthTransactions}
        previousMonth={precedingMonth}
        progress={progress}
        hasBudget={Boolean(budget)}
        unassignedExpenses={budget ? unassignedExpenseAmount : 0}
      />

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">Movimientos del mes</h2>
          <Link to="/history" className="text-xs font-bold text-accent">Ver historial</Link>
        </div>
        {monthTransactions.length ? (
          <CompactMovementList
            transactions={monthTransactions.slice(0, 5)}
            categories={categories}
            currency={currency}
          />
        ) : (
          <Card className="p-5 text-sm text-slate-400">No hay movimientos registrados para este mes.</Card>
        )}
      </section>
    </div>
  );
}
