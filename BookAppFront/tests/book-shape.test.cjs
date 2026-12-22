const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/utils/bookShape.ts'), 'utf8');
const context = { exports: {} };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
const { bookShape, mayBePlaceholder, flippedAngle, showsBack } = context.exports;
const size = (width, height = 400) => ({ width, height });

test('the spine photo decides the thickness', () => {
  assert.deepEqual({ ...bookShape(size(265), size(37), size(266), 186) }, { width: 123, height: 186, thickness: 17 });
  assert.equal(bookShape(size(265), size(11), size(266), 186).thickness, 5);
});

test('books without a real spine, or with covers that do not match, stay flat', () => {
  assert.equal(bookShape(size(265), size(280), size(280), 186), null);
  assert.equal(bookShape(size(400, 240), size(37), size(400, 240), 186), null);
  assert.equal(bookShape(size(265), size(37), size(400), 186), null);
  assert.equal(bookShape(size(265), size(0, 0), size(266), 186), null);
});

test('only the exact placeholder size needs a second look', () => {
  assert.equal(mayBePlaceholder(size(280)), true);
  assert.equal(mayBePlaceholder(size(282)), false);
});

test('flipping alternates between the covers and always turns the same way', () => {
  let angle = 35;
  for (const back of [true, false, true, false]) {
    const next = flippedAngle(angle);
    assert.ok(next > angle);
    assert.equal(showsBack(next), back);
    angle = next;
  }
  for (const from of [-170, -95, 100, 179]) {
    assert.ok(flippedAngle(from) > from);
    assert.equal(showsBack(flippedAngle(from)), false);
  }
});
