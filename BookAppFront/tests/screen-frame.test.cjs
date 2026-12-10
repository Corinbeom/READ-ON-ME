const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/screenFrame.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { usesWideFrame, isWideViewport, wideBreakpoint } = context.exports;

test('only the logged-out home and the trial spread into two columns', () => {
  assert.equal(usesWideFrame('/', false), true);
  assert.equal(usesWideFrame('/try', false), true);
  assert.equal(usesWideFrame('/try/', true), true);
  assert.equal(usesWideFrame('/', true), false);
  assert.equal(usesWideFrame('/search', false), false);
  assert.equal(usesWideFrame('/auth/register', false), false);
});

test('desktop layout starts at the breakpoint on web only', () => {
  assert.equal(isWideViewport('web', wideBreakpoint), true);
  assert.equal(isWideViewport('web', wideBreakpoint - 1), false);
  assert.equal(isWideViewport('ios', 1366), false);
});
