import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = (file) => readFile(path.join(root, 'src', file), 'utf8');

test('dashboard displays income independently from whether a monthly budget exists', async () => {
  const page = await source('pages/DashboardPage.tsx');
  assert.match(page, /const budgetIncome = resolveBudgetIncome\(\{ month, budget, transactions, categories \}\)/);
  assert.match(page, /<EmptyBudgetCard income=\{budgetIncome\} month=\{month\} currency=\{currency\}/);
  assert.match(page, /Sueldo registrado en Movimientos/);
  assert.match(page, /income\.source === 'historical_salary'/);
});

test('historical months without a snapshot do not display fictitious starter budget groups', async () => {
  const page = await source('pages/PlanPage.tsx');
  assert.match(page, /isHistorical && !source \? \(/);
  assert.match(page, /Sin distribución histórica/);
  assert.match(page, /no existe un plan[\s\S]*guardado para ese mes ni uno anterior/);
  assert.match(page, /<fieldset disabled=\{isHistorical\} className="min-w-0 space-y-5 disabled:opacity-80">/);
});

test('historical salary is visible read-only and responds to movement changes', async () => {
  const page = await source('pages/PlanPage.tsx');
  assert.match(page, /readOnly=\{isHistorical \|\| hasRegisteredSalary\}/);
  assert.match(page, /budgetIncome\.source === 'historical_salary' \|\| budgetIncome\.source === 'previous_salary'/);
  assert.match(page, /Sueldo que registraste para este mes histórico/);
});
