const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const source = readFileSync(path.join(__dirname, '../src/utils/serifAccent.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { serifAccentFontStyle } = context.exports;

test('latin wordmarks keep the serif italic accent', () => {
  assert.equal(serifAccentFontStyle('Read On Me', 'web'), 'italic');
  assert.equal(serifAccentFontStyle('Norwegian Wood', 'ios'), 'italic');
});
test('hangul text is never slanted because the Korean serif has no italic face', () => {
  assert.equal(serifAccentFontStyle('검색.', 'web'), 'normal');
  assert.equal(serifAccentFontStyle('채식주의자', 'ios'), 'normal');
  assert.equal(serifAccentFontStyle('1984 (한국어판)', 'web'), 'normal');
});
test('android and empty titles stay upright', () => {
  assert.equal(serifAccentFontStyle('Read On Me', 'android'), 'normal');
  assert.equal(serifAccentFontStyle(undefined, 'web'), 'normal');
});
