const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/guestTrial.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {}, Date, JSON, Number, Set };
vm.runInNewContext(outputText, context);
const { shelve, pickCandidates, readStoredTrial, storedTrial, borrowableHeadline, countTrialLines, guestTrialExample, guestTrialMaxLines, pickNote, noPickNote, otherSituations } = context.exports;

const book = (isbn13, { hasBook = true, loanAvailable = true, status = 'OK' } = {}) =>
  ({ line: isbn13, isbn13, title: isbn13, authors: [], thumbnail: null, exact: true, hasBook, loanAvailable, status });
const A = book('9788936434120');
const B = book('9788936433598');
const LOAN = book('9791161571188', { loanAvailable: false });
const NONE = book('9788956607108', { hasBook: false, loanAvailable: false });
const ERR = book('9781451673319', { hasBook: null, loanAvailable: null, status: 'UNKNOWN' });

test('books are shelved by what the library said yesterday', () => {
  const shelf = shelve([A, LOAN, NONE, ERR]);
  assert.deepEqual([shelf.borrowable, shelf.onLoan, shelf.notHeld, shelf.unknown].map(list => list.length), [1, 1, 1, 1]);
});

test('galpi picks only from borrowable books when there are two, and says so when it widens', () => {
  assert.equal(pickCandidates([A, B, LOAN]).scope, 'borrowable');
  assert.equal(pickCandidates([A, B, LOAN]).books.length, 2);
  assert.equal(pickCandidates([A, LOAN, NONE]).scope, 'held');
  assert.equal(pickCandidates([A, NONE]).scope, 'all');
  assert.equal(pickCandidates([A]), null);
});

test('a stored trial survives a week and rejects tampered values', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  const raw = JSON.stringify(storedTrial('111020', '정독도서관', [A, B, A], now));
  assert.equal(readStoredTrial(raw, now).isbns.length, 2);
  assert.equal(readStoredTrial(raw, new Date('2026-12-18T00:00:00Z')), null);
  assert.equal(readStoredTrial(JSON.stringify({ libCode: 'abc', libName: 'x', isbns: [], savedAt: now.toISOString() }), now), null);
  assert.equal(readStoredTrial(JSON.stringify({ libCode: '1', libName: 'x', isbns: ['123'], savedAt: now.toISOString() }), now), null);
  assert.equal(readStoredTrial('not json', now), null);
});

test('headline counts borrowable books and the example fits the limit', () => {
  assert.equal(borrowableHeadline([A, B, LOAN]), '3권 중 2권, 지금 빌릴 수 있어요');
  assert.equal(borrowableHeadline([LOAN]), '1권 중 지금 빌릴 수 있는 책은 없어요');
  assert.ok(countTrialLines(guestTrialExample) <= guestTrialMaxLines);
  assert.equal(countTrialLines('a\n\n b \r\nc'), 3);
});

test('when Galpi picks nothing, the note says why and points to the books already found', () => {
  const note = noPickNote(' 주말에 단숨에 ', 5);
  assert.match(note, /아직 소개를 읽어 보지 못한 책이 많아서, “주말에 단숨에”에 맞는 책을 고르지 못했어요\./);
  assert.match(note, /상황을 바꿔도 같은 결과가 나올 수 있어요\. .* 5권은 이미 찾았으니/);
  assert.doesNotMatch(noPickNote('주말에', 0), /이미 찾았으니/);
  assert.equal(otherSituations('주말에 단숨에').includes('주말에 단숨에'), false);
  assert.equal(otherSituations('출근길').length, 4);
});

test('pick note says why only one book came back', () => {
  assert.equal(pickNote('borrowable', 2), '지금 빌릴 수 있는 책 가운데서 골랐어요.');
  assert.match(pickNote('borrowable', 1), /^지금 빌릴 수 있는 책 가운데서 골랐어요\. .*한 권만 골랐어요\.$/);
  assert.match(pickNote('all', 1), /붙여넣은 목록 전체에서 골랐어요\. .*한 권만/);
});
