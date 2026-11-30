import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBudgetIncome } from '../src/services/budget/resolveBudgetIncome.ts';
import { calculateBudgetProgress } from '../src/services/budget/budgetMath.ts';
import { resolveMonthlyBudget } from '../src/services/budget/resolveMonthlyBudget.ts';

const salaryCategory = { id: 'salary-id', name: 'Sueldo', type: 'income' };
const otherIncomeCategory = { id: 'bonus', name: 'Bonificación', type: 'income' };
const expenseCategory = { id: 'costs', name: 'Sueldo', type: 'expense' };
const groups = [
  { id: 'fixed', name: 'Gastos fijos', kind: 'expense', percentage: 70, categoryIds: [], color: '#ffffff', savingsPlanId: '' },
  { id: 'variable', name: 'Variables', kind: 'expense', percentage: 20, categoryIds: [], color: '#eeeeee', savingsPlanId: '' },
  { id: 'saving', name: 'Ahorro', kind: 'saving', percentage: 10, categoryIds: [], color: '#dddddd', savingsPlanId: '' },
];
function budget(month, incomeAmount = 1900000) {
  return { id: month, month, incomeAmount, groups };
}
function movement(month, day, amount, overrides = {}) {
  return {
    id: month + '/' + day + '/' + amount,
    type: 'income', categoryId: 'salary-id', categoryName: 'Sueldo',
    amount, transactionDate: new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, day, 12),
    ...overrides,
  };
}
const base = {
  month: '2026-11', budget: budget('2026-10'), currentMonth: '2026-11',
  categories: [salaryCategory, otherIncomeCategory, expenseCategory],
};

test('salary from the selected month replaces the inherited plan salary', () => {
  const input = { ...base, transactions: [
    movement('2026-10', 5, 1900000),
    movement('2026-11', 5, 2050000),
    movement('2026-11', 6, 400000, { categoryId: 'bonus', categoryName: 'Bonificación' }),
  ] };
  const result = resolveBudgetIncome(input);
  assert.deepEqual(result, {
    amount: 2050000, source: 'monthly_salary', sourceMonth: '2026-11',
    provisional: false, salaryMovements: 1,
  });
  assert.equal(Math.round(result.amount * 0.7), 1435000);
});

test('multiple partial Sueldo income movements sum within the same month', () => {
  const result = resolveBudgetIncome({
    ...base, transactions: [movement('2026-11', 2, 1000000), movement('2026-11', 15, 1100000)],
  });
  assert.equal(result.amount, 2100000);
  assert.equal(result.salaryMovements, 2);
});

test('without current salary, most recent prior salary becomes provisional', () => {
  const result = resolveBudgetIncome({
    ...base, month: '2027-01',
    transactions: [movement('2026-09', 5, 1500000), movement('2026-11', 5, 2100000)],
  });
  assert.deepEqual(result, {
    amount: 2100000, source: 'previous_salary', sourceMonth: '2026-11',
    provisional: true, salaryMovements: 1,
  });
});

test('an explicit saved month retains its manual amount until its own salary is registered', () => {
  const saved = budget('2026-11', 2230000);
  const empty = resolveBudgetIncome({
    ...base, budget: saved, transactions: [movement('2026-10', 5, 1900000)],
  });
  assert.equal(empty.amount, 2230000);
  assert.equal(empty.source, 'monthly_snapshot');
  const withSalary = resolveBudgetIncome({
    ...base, budget: saved, transactions: [movement('2026-11', 5, 2050000)],
  });
  assert.equal(withSalary.amount, 2050000);
  assert.equal(saved.incomeAmount, 2230000);
});

test('historical months retain their own salary, without rewriting saved plan snapshots', () => {
  const saved = budget('2026-10', 1800000);
  const transactions = [movement('2026-10', 5, 2050000), movement('2026-11', 5, 2300000)];
  const result = resolveBudgetIncome({
    ...base, month: '2026-10', budget: saved, transactions,
  });
  assert.equal(result.amount, 2050000);
  assert.equal(result.source, 'historical_salary');
  assert.equal(result.provisional, false);
  assert.equal(saved.incomeAmount, 1800000);
});

test('a historical plan without an own Sueldo movement keeps its saved base', () => {
  const saved = budget('2026-10', 1800000);
  const result = resolveBudgetIncome({
    ...base, month: '2026-10', budget: saved,
    transactions: [movement('2026-11', 5, 2300000)],
  });
  assert.equal(result.amount, 1800000);
  assert.equal(result.source, 'historical_plan');
});

test('old salary transactions remain recognized after category rename/removal', () => {
  const result = resolveBudgetIncome({
    ...base, categories: [otherIncomeCategory],
    transactions: [movement('2026-11', 5, 2010000)],
  });
  assert.equal(result.amount, 2010000);
});

test('salary category matches by id, but expense income impostors are excluded', () => {
  const result = resolveBudgetIncome({
    ...base, transactions: [
      movement('2026-11', 5, 1900000, { categoryName: 'Renombrado' }),
      movement('2026-11', 6, 999999, { type: 'expense', categoryId: 'costs', categoryName: 'Sueldo' }),
    ],
  });
  assert.equal(result.amount, 1900000);
});

test('no future salary leaks into earlier months; inherited configured base is last resort', () => {
  const result = resolveBudgetIncome({
    ...base, transactions: [movement('2026-12', 5, 2500000)],
  });
  assert.equal(result.amount, 1900000);
  assert.equal(result.source, 'inherited_plan');
});

test('no salary or plan returns missing, allowing first-time configuration', () => {
  const result = resolveBudgetIncome({
    ...base, budget: null, transactions: [],
  });
  assert.equal(result.amount, null);
  assert.equal(result.source, 'missing');
});

test('does not count zero, unsafe amounts or invalid dates', () => {
  const result = resolveBudgetIncome({
    ...base, transactions: [
      movement('2026-11', 5, 0),
      movement('2026-11', 6, Number.MAX_SAFE_INTEGER + 1),
      movement('2026-11', 7, 1800000, { transactionDate: 'not a date' }),
    ],
  });
  assert.equal(result.source, 'inherited_plan');
});

test('the real salary changes assigned amounts while percentages and saved snapshot stay intact', () => {
  const snapshot = budget('2026-10', 1900000);
  const result = resolveBudgetIncome({
    ...base, budget: snapshot, transactions: [movement('2026-11', 5, 2050000)],
  });
  const derived = { ...snapshot, incomeAmount: result.amount };
  const progress = calculateBudgetProgress(derived, [], {});
  assert.deepEqual(progress.map((item) => item.assigned), [1435000, 410000, 205000]);
  assert.deepEqual(snapshot.groups.map((group) => group.percentage), [70, 20, 10]);
  assert.equal(snapshot.incomeAmount, 1900000);
});

test('salary recorded later in the month updates budget base without saving a new plan', () => {
  const first = resolveBudgetIncome({
    ...base, transactions: [movement('2026-10', 5, 1900000)],
  });
  const second = resolveBudgetIncome({
    ...base, transactions: [
      movement('2026-10', 5, 1900000),
      movement('2026-11', 22, 2120000),
    ],
  });
  assert.equal(first.amount, 1900000);
  assert.equal(first.provisional, true);
  assert.equal(second.amount, 2120000);
  assert.equal(second.provisional, false);
});

test('salary of months before the first saved plan is available, but no percentages are invented', () => {
  const savedBudgets = [budget('2026-11', 2100000)];
  const historicalMovements = [
    movement('2026-09', 5, 1750000),
    movement('2026-10', 5, 1850000),
    movement('2026-11', 5, 2100000),
  ];
  for (const [month, expectedSalary] of [['2026-09', 1750000], ['2026-10', 1850000]]) {
    const plan = resolveMonthlyBudget(savedBudgets, month);
    assert.equal(plan.budget, null, 'Must not inherit a plan from the future');
    const income = resolveBudgetIncome({
      ...base, month, currentMonth: '2026-11',
      budget: plan.budget, transactions: historicalMovements,
    });
    assert.equal(income.amount, expectedSalary);
    assert.equal(income.source, 'historical_salary');
    assert.equal(income.provisional, false);
  }
  assert.equal(savedBudgets[0].incomeAmount, 2100000);
});

test('a month without salary and without a previous plan reports missing rather than future salary', () => {
  const plan = resolveMonthlyBudget([budget('2026-11')], '2026-08');
  const income = resolveBudgetIncome({
    ...base, month: '2026-08', budget: plan.budget,
    transactions: [movement('2026-11', 5, 2400000)],
  });
  assert.equal(income.amount, null);
  assert.equal(income.source, 'missing');
});
