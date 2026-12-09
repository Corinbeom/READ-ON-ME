const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/libraryAvailability.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {}, URL };
vm.runInNewContext(outputText, context);
const { districtOf, libraryDistricts, filterLibraries, asOfLabel, availabilityStatus, shortLibraryName, libraryRegions } = context.exports;

const libraries = [
  { libCode: '1', libName: '정독도서관', address: '서울특별시 종로구 북촌로5길 48' },
  { libCode: '2', libName: '마포중앙도서관', address: '서울특별시 마포구 성산로 128' },
  { libCode: '3', libName: '남산도서관', address: '서울특별시 용산구 소월로 109' },
  { libCode: '4', libName: '주소 없는 도서관', address: '' },
];

test('districts come from the address and fall back to 기타', () => {
  assert.equal(districtOf('경기도 수원시 장안구 송정로 19'), '수원시');
  assert.equal(districtOf('세종특별자치시 한누리대로 2130'), '기타');
  assert.deepEqual([...libraryDistricts(libraries)], ['전체', '마포구', '용산구', '종로구', '기타']);
});

test('filtering narrows by district and by every typed word', () => {
  assert.deepEqual(filterLibraries(libraries, '종로구', '').map(l => l.libCode), ['1']);
  assert.deepEqual(filterLibraries(libraries, '전체', '마포 성산').map(l => l.libCode), ['2']);
  assert.equal(filterLibraries(libraries, null, '').length, 4);
});

test('the badge never claims a loan the library cannot make', () => {
  const base = { libName: '서울특별시교육청정독도서관', asOf: '2026-12-06', status: 'OK' };
  assert.equal(availabilityStatus({ ...base, hasBook: true, loanAvailable: true }).tone, 'available');
  const onLoan = availabilityStatus({ ...base, hasBook: true, loanAvailable: false });
  assert.equal(onLoan.tone, 'onLoan');
  assert.match(onLoan.detail, /반납되면/);
  assert.equal(availabilityStatus({ ...base, hasBook: false, loanAvailable: false }).tone, 'notHeld');
  for (const status of ['UNKNOWN', 'QUOTA_EXHAUSTED']) {
    const badge = availabilityStatus({ ...base, status, hasBook: null, loanAvailable: null });
    assert.equal(badge.tone, 'unknown');
    assert.match(badge.label, /확인할 수 없어요/);
  }
  assert.equal(asOfLabel('2026-12-06'), '12월 6일 기준');
});

test('library names drop the operating office but never become empty', () => {
  assert.equal(shortLibraryName('서울특별시교육청정독도서관'), '정독도서관');
  assert.equal(shortLibraryName('경기도교육청 수원선경도서관'), '수원선경도서관');
  assert.equal(shortLibraryName('마포중앙도서관'), '마포중앙도서관');
  assert.equal(shortLibraryName('교육청'), '교육청');
});

test('all seventeen Naru region codes are offered once', () => {
  const codes = libraryRegions.map(region => region.code);
  assert.equal(new Set(codes).size, 17);
  assert.ok(codes.includes('11') && codes.includes('39'));
});

test('the to-read shelf puts books you can borrow now first and keeps the rest in order', () => {
  const { availableFirst, availableCount, shelfAvailability, availabilitySummary } = context.exports;
  const base = { libName: '화성시립남양도서관', asOf: '2026-12-08', status: 'OK' };
  const byIsbn = {
    a: { ...base, hasBook: true, loanAvailable: false },
    b: { ...base, hasBook: true, loanAvailable: true },
    c: { ...base, hasBook: false, loanAvailable: false },
    d: { ...base, hasBook: null, loanAvailable: null, status: 'UNKNOWN' },
    e: { ...base, hasBook: true, loanAvailable: true },
  };
  const books = ['d', 'a', 'x', 'c', 'b', 'e'];
  assert.deepEqual([...availableFirst(books, isbn => isbn, byIsbn)], ['b', 'e', 'a', 'c', 'd', 'x']);
  assert.equal(availableCount(books, isbn => isbn, byIsbn), 2);
  assert.equal(shelfAvailability(byIsbn.b).label, '대출 가능');
  assert.equal(shelfAvailability(byIsbn.a).label, '대출 중');
  assert.equal(shelfAvailability(byIsbn.c).label, '도서관에 없음');
  assert.equal(shelfAvailability(byIsbn.d), null);
  assert.equal(shelfAvailability(undefined), null);
  assert.equal(availabilitySummary(2, byIsbn), '12월 8일 기준 화성시립남양도서관에서 2권 대출 가능');
  assert.equal(availabilitySummary(0, { a: byIsbn.a }), '12월 8일 기준 화성시립남양도서관에서 대출 가능한 책이 없어요');
  assert.equal(availabilitySummary(0, { d: byIsbn.d }), null);
  assert.equal(availabilitySummary(0, {}), null);
  assert.equal(context.exports.availabilityAsOf(byIsbn), '12월 8일 기준');
  assert.equal(context.exports.availabilityAsOf({ d: byIsbn.d }), null);
});

test('the before-visit box only links web addresses and names the date it is based on', () => {
  const { safeHomepage, visitHours, telHref, beforeVisitNote } = context.exports;
  assert.equal(safeHomepage('http://jeongdok.sen.go.kr'), 'http://jeongdok.sen.go.kr/');
  assert.equal(safeHomepage('javascript:alert(1)'), null);
  assert.equal(safeHomepage(null), null);
  assert.equal(visitHours({ operatingTime: '평일 09:00~22:00', closed: '매주 월요일' }), '운영 평일 09:00~22:00 · 휴관 매주 월요일');
  assert.equal(visitHours({ operatingTime: null, closed: '매주 월요일' }), '휴관 매주 월요일');
  assert.equal(visitHours({ operatingTime: null, closed: null }), null);
  assert.equal(telHref('031-8059-2600'), 'tel:03180592600');
  assert.equal(telHref('없음'), null);
  const base = { libName: '화성시립남양도서관', asOf: '2026-12-08', status: 'OK' };
  assert.equal(beforeVisitNote({ ...base, hasBook: true, loanAvailable: true }), '12월 8일 마감 뒤에 다른 사람이 빌렸을 수 있어요.');
  assert.equal(beforeVisitNote({ ...base, hasBook: true, loanAvailable: false }), '12월 8일 마감 뒤에 반납됐을 수 있어요.');
  assert.equal(beforeVisitNote({ ...base, hasBook: false, loanAvailable: false }), null);
});
