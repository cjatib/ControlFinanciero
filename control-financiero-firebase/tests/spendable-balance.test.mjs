import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { calculateSpendableBalance } from '../src/services/dashboard/spendableBalance.ts';

function savingsProgress(id, actual, assigned = 100666) {
  return {
    group: {
      id: 'group-' + id, name: id, kind: 'saving', savingsPlanId: id,
      percentage: 5, categoryIds: [], color: '#A6D9C7',
    },
    assigned, actual, remaining: Math.max(0, assigned - actual),
    progress: assigned > 0 ? actual / assigned * 100 : 0, overBudget: false,
  };
}
function expenseProgress(actual) {
  return {
    group: { id: 'expense', name: 'Gastos fijos', kind: 'expense', savingsPlanId: '',
      percentage: 70, categoryIds: ['market'], color: '#B7C6FA' },
    assigned: 1409327, actual, remaining: 0, progress: 0, overBudget: false,
  };
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = (file) => readFile(path.join(root, 'src', file), 'utf8');

test('December screenshot: subtract actual 201332 savings, not the entire planned allocation', () => {
  const balance = 2013324 - 281560;
  const progress = [
    expenseProgress(202436),
    savingsProgress('emergency', 100666),
    savingsProgress('vacations', 0),
    savingsProgress('personal', 100666),
  ];
  assert.deepEqual(calculateSpendableBalance({ balance }, progress), {
    movementsBalance: 1731764,
    recordedSavings: 201332,
    availableToSpend: 1530432,
  });
});

test('a savings percentage without contributions does not reduce available money', () => {
  const progress = [savingsProgress('emergency', 0, 500000)];
  assert.equal(calculateSpendableBalance({ balance: 900000 }, progress).availableToSpend, 900000);
});

test('contributions reduce balance once per linked plan, even if a plan is accidentally repeated', () => {
  const entry = savingsProgress('same-plan', 85000);
  const progress = [entry, { ...entry, group: { ...entry.group, id: 'duplicate-group' } }];
  assert.equal(calculateSpendableBalance({ balance: 500000 }, progress).recordedSavings, 85000);
});

test('unlinked savings goals do not deduct fictitious amounts', () => {
  const unlinked = savingsProgress('', 50000);
  const actual = savingsProgress('linked', 25000);
  assert.equal(calculateSpendableBalance({ balance: 500000 }, [unlinked, actual]).availableToSpend, 475000);
});

test('real contributions are deducted even when they exceed the planned savings target', () => {
  const result = calculateSpendableBalance({ balance: 100000 }, [savingsProgress('emergency', 135000, 100000)]);
  assert.equal(result.recordedSavings, 135000);
  assert.equal(result.availableToSpend, -35000);
});

test('dashboard shows spendable amount and raw movements separately and waits for savings loading', async () => {
  const dashboard = await source('pages/DashboardPage.tsx');
  const hook = await source('hooks/useBudgetSavings.ts');
  const distribution = await source('components/dashboard/BudgetDistributionSummary.tsx');
  assert.match(dashboard, /calculateSpendableBalance\(summary, progress\)/);
  assert.match(dashboard, /Disponible para gastar/);
  assert.match(dashboard, /Saldo de movimientos/);
  assert.match(dashboard, /Aportes de ahorro vinculados/);
  assert.match(dashboard, /transactionsLoading \|\| budgetLoading \|\| savingsLoading/);
  assert.match(dashboard, /savingsError \? 'No disponible'/);
  assert.match(hook, /loading: !failed && received.size < ids.length/);
  assert.match(hook, /state.key === queryKey/);
  assert.match(distribution, /descuentan de «Disponible para gastar»/);
});
