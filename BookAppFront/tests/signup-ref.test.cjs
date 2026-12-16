const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/signupRef.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { parseSignupRef, nextStoredRef, shouldForgetRef, validRef } = context.exports;

test('reads a clean ref from the query string', () => {
  assert.equal(parseSignupRef('?ref=threads'), 'threads');
  assert.equal(parseSignupRef('?utm=x&ref=Disquiet&b=1'), 'disquiet');
  assert.equal(parseSignupRef('?ref=book_cafe-2'), 'book_cafe-2');
});

test('ignores missing, empty, oversize or unsafe refs', () => {
  for (const search of ['', '?x=1', '?ref=', '?ref=a%20b', '?ref=%E0%A4%A', '?ref=<script>', `?ref=${'x'.repeat(33)}`, '?preref=threads']) {
    assert.equal(parseSignupRef(search), null, search);
  }
});

test('keeps the first source a reader came from', () => {
  assert.equal(nextStoredRef(null, 'threads'), 'threads');
  assert.equal(nextStoredRef('threads', 'disquiet'), 'threads');
  assert.equal(nextStoredRef('BROKEN VALUE', 'disquiet'), 'disquiet');
  assert.equal(nextStoredRef(null, null), null);
});

test('forgets the ref once the server has answered', () => {
  assert.equal(shouldForgetRef(204), true);
  assert.equal(shouldForgetRef(400), true);
  assert.equal(shouldForgetRef(401), false);
  assert.equal(shouldForgetRef(503), false);
  assert.equal(shouldForgetRef(undefined), false);
});

test('only a stored value that still looks like a link tag goes out with guest-trial requests', () => {
  assert.equal(validRef('naverblog'), 'naverblog');
  assert.equal(validRef(null), null);
  assert.equal(validRef(''), null);
  assert.equal(validRef('Bad Ref!'), null);
  assert.equal(validRef('x'.repeat(33)), null);
});
