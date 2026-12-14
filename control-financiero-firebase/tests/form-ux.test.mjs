import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = (file) => readFile(path.join(root, 'src', file), 'utf8');

test('all six creation/editing forms share accessible compact actions', async () => {
  const forms = [
    'forms/TransactionForm.tsx',
    'forms/CategoryForm.tsx',
    'forms/SavingsPlanForm.tsx',
    'forms/CreditForm.tsx',
    'forms/SavingsEntryForm.tsx',
    'forms/CreditInstallmentForm.tsx',
  ];
  for (const file of forms) {
    const content = await source(file);
    assert.match(content, /<FormActions\b/, file + ' has no shared primary/cancel actions');
    assert.match(content, /className="space-y-3\.5"/, file + ' should use compact spacing');
  }
});

test('optional details preserve existing descriptions on edit and store the draft in parent state', async () => {
  const component = await source('components/ui/OptionalDetails.tsx');
  assert.match(component, /useState\(defaultOpen\)/);
  assert.doesNotMatch(component, /onChange\(|setFormState\(/);
  for (const file of [
    'forms/TransactionForm.tsx',
    'forms/CreditForm.tsx',
    'forms/SavingsEntryForm.tsx',
    'forms/CreditInstallmentForm.tsx',
  ]) {
    const content = await source(file);
    assert.match(content, /<OptionalDetails[^>]+defaultOpen=\{Boolean\(initialValue\?\.description\?\.trim\(\)\)\}/,
      file + ' must reveal an existing description on edit');
  }
});

test('transaction editor retains fixed save action and form association', async () => {
  const page = await source('pages/TransactionsPage.tsx');
  const form = await source('forms/TransactionForm.tsx');
  assert.match(page, /form="transaction-editor"/);
  assert.match(page, /footer=\{/);
  assert.match(form, /id=\{formId\}/);
  assert.match(form, /\{!hideActions \?/);
});

test('modal has iPhone safe-area handling, close label and dialog focus isolation', async () => {
  const modal = await source('components/ui/Modal.tsx');
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /aria-label="Cerrar sin guardar"/);
  assert.match(modal, /env\(safe-area-inset-bottom\)/);
  assert.match(modal, /document\.querySelectorAll\('\[role="dialog"\]\[aria-modal="true"\]'\)/);
});

test('category choices remain scrollable within the mobile modal', async () => {
  const combobox = await source('components/ui/Combobox.tsx');
  assert.match(combobox, /className="relative z-30/);
  assert.match(combobox, /sm:absolute/);
  assert.match(combobox, /max-h-48 overflow-y-auto/);
  assert.match(combobox, /data-combobox-expanded/);
  const modal = await source('components/ui/Modal.tsx');
  assert.match(modal, /querySelector\('\[data-combobox-expanded="true"\]'\)/);
});

test('all four primary creation forms open centered on iPhone', async () => {
  const cases = [
    ['pages/TransactionsPage.tsx', 'description="Registra el monto, la categoría y la fecha."'],
    ['pages/CategoriesPage.tsx', 'description="Asigna un nombre y personaliza su apariencia."'],
    ['pages/CreditsPage.tsx', 'description="Indica el monto, las cuotas y el primer vencimiento."'],
    ['pages/SavingsPage.tsx', 'description="Establece el nombre y la meta mensual."'],
  ];
  for (const [file, description] of cases) {
    const page = await source(file);
    const start = page.indexOf(description);
    assert.ok(start >= 0, file + ' missing creation modal description');
    const tagEnd = page.indexOf('\n      >', start);
    assert.ok(tagEnd > start, file + ' missing modal opening tag');
    const props = page.slice(start, tagEnd);
    assert.match(props, /\n\s+centered(?:\s|$)/, file + ' creation form must be vertically centered');
  }
  const modal = await source('components/ui/Modal.tsx');
  assert.match(modal, /centered \? 'items-center/);
  assert.match(modal, /maxHeight: 'calc\(100dvh/);
  assert.match(modal, /overflow-y-auto overscroll-contain/);
});

test('savings plan detail opens vertically centered while retaining the scrollable shared dialog', async () => {
  const savingsPage = await source('pages/SavingsPage.tsx');
  assert.match(savingsPage, /open=\{Boolean\(selectedPlan\)\}[\s\S]*?onClose=\{closePlanDetails\}\s+centered\s*>/,
    'the Ahorro detail modal shown from a plan card must be centered');
  const modal = await source('components/ui/Modal.tsx');
  assert.match(modal, /centered \? 'items-center/);
  assert.match(modal, /maxHeight: 'calc\(100dvh/);
  assert.match(modal, /overflow-y-auto overscroll-contain/);
});

test('native iPhone month picker is clipped to a salary-width field and remains interactive', async () => {
  const page = await source('pages/PlanPage.tsx');
  assert.match(page, /relative flex h-14 w-full min-w-0 max-w-full items-center justify-center overflow-hidden rounded-2xl border/);
  assert.match(page, /<span aria-hidden="true" className="pointer-events-none truncate text-lg font-semibold text-ink">\s*\{monthTitle\(month\)\}/);
  assert.match(page, /<input id="budget-month" type="month" value=\{month\} onChange=\{\(e\) => setMonth\(e\.target\.value\)\}/);
  assert.match(page, /aria-label="Mes de planificación"/);
  assert.match(page, /className="absolute inset-0 h-full w-full min-w-0 max-w-full cursor-pointer opacity-0" required/);
  assert.match(page, /id="budget-income"[\s\S]*?className="h-14 w-full rounded-2xl/);
  assert.match(page, /Los cambios solo afectarán al mes seleccionado/);
});

test('history editor, credit detail and installment editor use centered iPhone dialogs', async () => {
  const history = await source('pages/HistoryPage.tsx');
  const credits = await source('pages/CreditsPage.tsx');
  const modal = await source('components/ui/Modal.tsx');

  assert.match(
    history,
    /<Modal\s+open=\{modalOpen\}\s+title="Editar movimiento"[\s\S]*?\scentered\s+onClose=\{closeModal\}/,
    'Historias: Editar movimiento must open vertically centered',
  );
  assert.match(
    credits,
    /<Modal\s+open=\{Boolean\(selectedCredit\)\}[\s\S]*?onClose=\{closeCreditDetails\}\s+centered\s*>/,
    'Creditos: detail modal must open vertically centered',
  );
  assert.match(
    credits,
    /<Modal\s+open=\{installmentModalOpen && Boolean\(selectedCredit\)\}[\s\S]*?\scentered\s+onClose=\{closeInstallmentModal\}/,
    'Creditos: installment form must open vertically centered',
  );

  // The shared modal already has an internal scroll area and a bounded iOS height.
  assert.match(modal, /centered \? 'items-center pb-3'/);
  assert.match(modal, /maxHeight: 'calc\(100dvh/);
  assert.match(modal, /min-h-0 flex-1 overflow-y-auto overscroll-contain/);
  assert.match(modal, /env\(safe-area-inset-bottom\)/);
});


test('Plan isolates scrolling above bottom navigation and hides the floating create shortcut on iPhone', async () => {
  const layout = await source('layout/AppLayout.tsx');
  assert.match(layout, /const onPlanScreen = location\.pathname === '\/plan'/);
  assert.match(layout, /onPlanScreen \? 'h-\[100dvh\] overflow-y-hidden' : 'min-h-\[100dvh\]'/);
  assert.match(layout, /onPlanScreen \? 'h-full min-h-0' : 'min-h-\[100dvh\]'/);
  assert.match(layout, /onPlanScreen \? 'min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain' : ''/);
  // Plan's scroll viewport ends immediately above the nav, instead of
  // reserving the larger generic page padding and hiding usable screen area.
  assert.match(layout, /paddingBottom: onPlanScreen\s*\? 'calc\(5\.25rem \+ env\(safe-area-inset-bottom\)\)'\s*: 'calc\(7rem \+ env\(safe-area-inset-bottom\)\)'/);
  assert.match(layout, /!onTransactionsScreen && !onSavingsScreen && !onPlanScreen && !isSecondary && !moreOpen/);
  assert.match(layout, /onPlanScreen \? 'absolute' : 'fixed'/);
  assert.match(layout, /aria-label="Navegación principal"/);
});

test('Savings entry create and edit dialogs are centered without changing savings logic', async () => {
  const savings = await source('pages/SavingsPage.tsx');
  assert.match(
    savings,
    /open=\{entryModalOpen && Boolean\(selectedPlan\)\}[\s\S]*?description="Anota cuánto ahorraste y cuándo\."[\s\S]*?onClose=\{closeEntryModal\}\s+centered\s*>/,
  );
  assert.match(savings, /<SavingsEntryForm initialValue=\{selectedEntry\} onSubmit=\{handleSaveEntry\} onCancel=\{closeEntryModal\} \/>/);
  const modal = await source('components/ui/Modal.tsx');
  assert.match(modal, /centered \? 'items-center pb-3'/);
  assert.match(modal, /min-h-0 flex-1 overflow-y-auto overscroll-contain/);
});
