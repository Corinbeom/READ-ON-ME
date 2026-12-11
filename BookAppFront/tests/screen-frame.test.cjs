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

test('screens that lay out many books use the wide frame; forms stay narrow', () => {
  assert.equal(usesWideFrame('/'), true);
  assert.equal(usesWideFrame('/try/'), true);
  assert.equal(usesWideFrame('/search'), true);
  assert.equal(usesWideFrame('/my-library'), true);
  assert.equal(usesWideFrame('/ai-books'), true);
  assert.equal(usesWideFrame('/operations'), true);
  assert.equal(usesWideFrame('/book/9788936434120'), true);
  assert.equal(usesWideFrame('/auth/register'), false);
  assert.equal(usesWideFrame('/settings/library'), false);
  assert.equal(usesWideFrame('/notifications'), false);
});

test('desktop layout starts at the breakpoint on web only', () => {
  assert.equal(isWideViewport('web', wideBreakpoint), true);
  assert.equal(isWideViewport('web', wideBreakpoint - 1), false);
  assert.equal(isWideViewport('ios', 1366), false);
});
