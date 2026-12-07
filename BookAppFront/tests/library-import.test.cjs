const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/libraryImport.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { initialImportSelection, selectedImportIsbns, replaceImportItem, countImportLines } = context.exports;

const book = (isbn13, inLibrary = false) => ({ isbn13, title: isbn13, authors: [], thumbnail: null, publisher: null, inLibrary });
const items = [
  { line: 'a', status: 'MATCHED', match: book('1'), candidates: [] },
  { line: 'b', status: 'AMBIGUOUS', match: null, candidates: [book('2'), book('3', true)] },
  { line: 'c', status: 'ALREADY_IN_LIBRARY', match: book('4', true), candidates: [] },
  { line: 'd', status: 'LOOKUP_FAILED', match: null, candidates: [] },
];

test('only matched lines start selected', () => {
  assert.deepEqual({ ...initialImportSelection(items) }, { 0: '1', 1: null, 2: null, 3: null });
});

test('commit sends matched and chosen candidates but never shelf books', () => {
  const selection = { 0: '1', 1: '2', 2: '4', 3: null };
  assert.deepEqual([...selectedImportIsbns(items, selection)], ['1', '2']);
  assert.deepEqual([...selectedImportIsbns(items, { ...selection, 1: '3' })], ['1']);
  assert.deepEqual([...selectedImportIsbns(items, { 0: null, 1: null })], []);
});

test('retrying one failed line replaces only that line', () => {
  const next = { line: 'd', status: 'MATCHED', match: book('5'), candidates: [] };
  const result = replaceImportItem(items, initialImportSelection(items), 3, next);
  assert.equal(result.items[3].status, 'MATCHED');
  assert.equal(result.items[0], items[0]);
  assert.equal(result.selection[3], '5');
});

test('counts non-blank lines', () => {
  assert.equal(countImportLines('a\n\n b \r\n'), 2);
});
