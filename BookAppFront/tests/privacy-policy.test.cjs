const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

const source = readFileSync(path.join(__dirname, '../src/constants/privacyPolicy.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const context = { exports: {} };
vm.runInNewContext(outputText, context);
const { PRIVACY_POLICY } = context.exports;
const text = JSON.stringify(PRIVACY_POLICY);

test('privacy policy names every kind of personal data the service stores', () => {
  for (const item of ['이메일', '카카오 회원번호', '연령대', '서재', '갈피에게 보낸 질문', '도서관', '알림 주소',
    '마지막 접속일', '링크의 경로', '열람한 기록']) {
    assert.ok(text.includes(item), `missing: ${item}`);
  }
});

test('privacy policy discloses each service that receives personal data abroad', () => {
  for (const vendor of ['Anthropic', 'Google LLC', 'Groq', 'Cloudflare', 'Oracle', '브라우저 알림 서비스']) {
    assert.ok(text.includes(vendor), `missing: ${vendor}`);
  }
});

test('privacy policy has the legally required sections', () => {
  const titles = PRIVACY_POLICY.map(section => section.title).join(' ');
  for (const title of ['처리하는 개인정보', '이용 목적', '보관 기간', '제3자 제공', '국외 이전', '권리', '보호책임자', '구제', '변경']) {
    assert.ok(titles.includes(title), `missing section: ${title}`);
  }
});

test('privacy policy points members to in-app withdrawal', () => {
  assert.ok(text.includes('회원 탈퇴'), 'withdrawal path missing');
});
