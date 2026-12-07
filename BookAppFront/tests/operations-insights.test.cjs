const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/operationsInsights.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { attentionItems, percent, barWidth, latestCompleteCohort, refLabel, reasonLabel, weekLabel } = context.exports;

const now = new Date('2026-12-09T10:00:00+09:00');
const calm = {
  newFeedback: 0, oldestNewFeedbackAt: null, naruCallsToday: 100, naruDailyLimit: 25000,
  waitingWatches: 3, libraryAlertsLastWeek: 1, libraryAlertsOpenedLastWeek: 1, pushUsers: 2,
};

test('a quiet day raises nothing', () => {
  const items = attentionItems({ recommendation: { completedJobs: 40, errors: 1, p95TotalMs: 9000 }, attention: calm,
    growth: { cohorts: [{ weekStart: '2026-11-23', signups: 10, activated: 5, returned: 3, complete: true }], sources: [] } }, now);
  assert.equal(items.length, 0);
});

test('error rate is judged only with enough jobs and escalates', () => {
  assert.equal(attentionItems({ recommendation: { completedJobs: 4, errors: 4, p95TotalMs: null } }, now).length, 0);
  const warning = attentionItems({ recommendation: { completedJobs: 20, errors: 2, p95TotalMs: null } }, now);
  assert.equal(warning[0].level, 'warning');
  assert.equal(warning[0].title, '갈피 오류율 10%');
  const critical = attentionItems({ recommendation: { completedJobs: 20, errors: 4, p95TotalMs: null } }, now);
  assert.equal(critical[0].level, 'critical');
});

test('library quota warns at 80% and is critical at 95%; unknown usage is flagged', () => {
  assert.equal(attentionItems({ attention: { ...calm, naruCallsToday: 20000 } }, now)[0].level, 'warning');
  assert.equal(attentionItems({ attention: { ...calm, naruCallsToday: 24000 } }, now)[0].level, 'critical');
  assert.equal(attentionItems({ attention: { ...calm, naruCallsToday: null } }, now)[0].key, 'naru-unknown');
});

test('waiting feedback is raised after two days', () => {
  assert.equal(attentionItems({ attention: { ...calm, newFeedback: 2, oldestNewFeedbackAt: '2026-12-08T09:00:00+09:00' } }, now).length, 0);
  const items = attentionItems({ attention: { ...calm, newFeedback: 2, oldestNewFeedbackAt: '2026-12-05T09:00:00+09:00' } }, now);
  assert.equal(items[0].key, 'feedback-wait');
  assert.match(items[0].detail, /4일째/);
});

test('funnel warnings use the latest complete cohort with enough signups', () => {
  const cohorts = [
    { weekStart: '2026-11-23', signups: 10, activated: 2, returned: 1, complete: true },
    { weekStart: '2026-11-30', signups: 50, activated: 0, returned: 0, complete: false },
  ];
  const keys = attentionItems({ growth: { cohorts, sources: [] } }, now).map(item => item.key);
  assert.deepEqual([...keys], ['activation', 'return']);
  const small = [{ weekStart: '2026-11-23', signups: 3, activated: 0, returned: 0, complete: true }];
  assert.equal(attentionItems({ growth: { cohorts: small, sources: [] } }, now).length, 0);
});

test('critical items come first', () => {
  const items = attentionItems({
    recommendation: { completedJobs: 20, errors: 0, p95TotalMs: 30000 },
    attention: { ...calm, naruCallsToday: 24900 },
  }, now);
  assert.equal(items[0].level, 'critical');
  assert.equal(items[1].key, 'galpi-latency');
});

test('formatting helpers', () => {
  assert.equal(percent(1, 3), '33%');
  assert.equal(percent(1, 0), '—');
  assert.equal(barWidth(0, 10), '0%');
  assert.equal(barWidth(1, 1000), '2%');
  assert.equal(barWidth(5, 10), '50%');
  assert.equal(latestCompleteCohort([{ complete: true, weekStart: 'a' }, { complete: false, weekStart: 'b' }]).weekStart, 'a');
  assert.equal(latestCompleteCohort([]), null);
  assert.equal(refLabel('direct'), '경로 없음');
  assert.equal(reasonLabel('MY_LIST_PARTIAL'), '내 목록 한 권 + 새 책 한 권 (MY_LIST_PARTIAL)');
  assert.equal(reasonLabel('SOMETHING_NEW'), 'SOMETHING_NEW');
  assert.equal(refLabel('threads'), 'threads');
  assert.equal(weekLabel('2026-11-30'), '11/30 주');
});
