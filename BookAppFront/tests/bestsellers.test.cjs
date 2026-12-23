const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function load(name) {
  const source = readFileSync(path.join(__dirname, `../src/utils/${name}.ts`), 'utf8');
  const context = { exports: {}, require: request => load(request.replace('./', '')) };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
const { mainAuthor, bestsellerCards } = load('bestsellers');

test('only the writer is shown, without the Yes24 role words', () => {
  assert.equal(mainAuthor('헤르만 헤세 저/박병덕 역'), '헤르만 헤세');
  assert.equal(mainAuthor('조아란,권희,이정윤 저'), '조아란, 권희, 이정윤');
  assert.equal(mainAuthor('흔한남매 원저/백난도 글/유난희 그림'), '흔한남매');
  assert.equal(mainAuthor('나가노 글,그림 '), '나가노');
  assert.equal(mainAuthor('한강'), '한강');
});

test('cards keep the real rank and survive a missing cover', () => {
  const book = { rank: 3, isbn13: '9788937460586', title: '싯다르타', author: '헤르만 헤세 저', cover: null, link: 'https://www.yes24.com/product/goods/1' };
  const [card] = bestsellerCards({ asOf: '2026-12-23', books: [book] });
  assert.equal(card.rankLabel, '3위');
  assert.equal(card.thumbnail, '');
  assert.equal(bestsellerCards(null).length, 0);
});

test('a book that is also popular at libraries gets its library rank, with the age group when there is one', () => {
  const book = (isbn13, rank) => ({ rank, isbn13, title: '책', author: '저자 저', cover: null, link: 'https://www.yes24.com/product/goods/1' });
  const list = { asOf: '2026-12-23', books: [book('9788998441012', 2), book('9788937460586', 1)] };
  const loan = (isbn13, rank, ageGroup) => ({ isbn13, loanRanking: { rank, count: '10', date: '', source: '', ageGroup } });
  assert.deepEqual([...bestsellerCards(list, [loan('9788998441012', '3', 0), loan('', '1', 0)])].map(card => card.badge), ['도서관 인기 3위', undefined]);
  assert.equal(bestsellerCards(list, [loan('9788998441012', '2', 20)])[0].badge, '20대 도서관 2위');
});
