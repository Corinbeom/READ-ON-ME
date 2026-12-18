const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/constants/galpiExample.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { GALPI_EXAMPLE } = context.exports;
const reviewed = JSON.parse(readFileSync(path.join(__dirname, '../../BookAppAI/evaluation/reviewed/seed.json'), 'utf8'));
const byIsbn = new Map(reviewed.map(book => [book.isbn, book]));

test('every example book is a reviewed corpus book with the same title', () => {
  for (const book of [...GALPI_EXAMPLE.list, ...GALPI_EXAMPLE.picks]) {
    assert.equal(byIsbn.get(book.isbn)?.title, book.title, book.isbn);
  }
});

test('Galpi picks two books from the visitor-visible list', () => {
  const listed = new Set(GALPI_EXAMPLE.list.map(book => book.isbn));
  assert.equal(GALPI_EXAMPLE.picks.length, 2);
  for (const pick of GALPI_EXAMPLE.picks) assert.ok(listed.has(pick.isbn), pick.title);
});

test('Galpi only picks books the example shows as available now, and some are on loan', () => {
  const available = new Set(GALPI_EXAMPLE.list.filter(book => book.availableNow).map(book => book.isbn));
  for (const pick of GALPI_EXAMPLE.picks) assert.ok(available.has(pick.isbn), pick.title);
  assert.ok(available.size < GALPI_EXAMPLE.list.length);
});

test('each reason quotes evidence that really appears in the reviewed description', () => {
  for (const pick of GALPI_EXAMPLE.picks) {
    assert.ok(byIsbn.get(pick.isbn).contents.includes(pick.evidence), pick.title);
    assert.equal(byIsbn.get(pick.isbn).authors, pick.authors);
  }
});
