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
const { percent, barWidth, latestCompleteCohort, refLabel, reasonLabel, weekLabel, lastSeenLabel, outcomeLabel, shelfStatusLabel, delta, trialEventTime, trialEventSummary } = context.exports;

const now = new Date('2026-12-09T10:00:00+09:00');

test('delta compares the period with the one before it', () => {
  assert.deepEqual({ ...delta({ now: 14, before: 5 }, 7, '회') }, { text: '▲ 9 · 지난주 5회', tone: 'up' });
  assert.deepEqual({ ...delta({ now: 1, before: 3 }, 1, '명') }, { text: '▼ 2 · 어제 3명', tone: 'down' });
  assert.deepEqual({ ...delta({ now: 0, before: 0 }, 30, '건') }, { text: '변화 없음 · 지난 30일 0건', tone: 'flat' });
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

test('last seen is counted in Seoul calendar days', () => {
  assert.equal(lastSeenLabel(null, now), '접속 기록 없음');
  assert.equal(lastSeenLabel('2026-12-09T00:30:00+09:00', now), '오늘 접속');
  assert.equal(lastSeenLabel('2026-12-08T23:50:00+09:00', now), '어제 접속');
  assert.equal(lastSeenLabel('2026-12-08T14:59:00Z', now), '어제 접속');
  assert.equal(lastSeenLabel('2026-12-08T15:00:00Z', now), '오늘 접속');
  assert.equal(lastSeenLabel('2026-11-29T12:00:00+09:00', now), '10일 전 접속');
});

test('detail labels', () => {
  assert.equal(outcomeLabel('no_match'), '결과 없음');
  assert.equal(outcomeLabel('weird'), 'weird');
  assert.equal(shelfStatusLabel('READING'), '읽는 중');
});

test('guest trial events read as one line each, in Seoul time from the server', () => {
  assert.equal(trialEventTime('2026-12-16T15:27:03.123+09:00'), '12/16 15:27');
  assert.equal(trialEventTime('oops'), 'oops');
  assert.equal(trialEventSummary({ createdAt: '', step: 'borrowable', lines: 8, found: 7, borrowable: 4 }),
    '대출 확인 · 8줄 붙여넣음 → 7권 찾음 → 4권 대출 가능');
  assert.equal(trialEventSummary({ createdAt: '', step: 'pick', lines: 7, picked: 2, status: 'MODEL' }), '갈피 고르기 · 7권 중 2권 고름');
  assert.equal(trialEventSummary({ createdAt: '', step: 'pick', lines: 6, picked: 0, status: 'NO_MATCH' }),
    '갈피 고르기 · 6권 중 0권 (근거 있는 책 없음)');
});
