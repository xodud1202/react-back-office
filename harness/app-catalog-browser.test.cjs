const { strict: assert } = require('node:assert');
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const base = {
  appId: 1,
  appName: '꾸깃냥',
  description: '퍼즐 게임',
  iconDataUrl: null,
  privacyUrl: 'https://example.com/privacy',
  termsUrl: 'https://example.com/terms',
  storeUrl: null,
  displayYn: 'Y',
  releaseYn: 'Y',
  sortOrder: 10,
};
const records = [base];
const saves = [];
const policySaves = [];
const documents = [
  { appId: 1, appName: '꾸깃냥', documentType: 'PRIVACY', title: '꾸깃냥 개인정보 처리방침',
    content: '<p>첫 문단</p><p>둘째 문단</p>', updatedAt: '2026-12-24T10:00:00' },
  { appId: 1, appName: '꾸깃냥', documentType: 'TERMS', title: '꾸깃냥 서비스 약관',
    content: '<p>기존 서비스 약관</p>', updatedAt: '2026-12-24T10:00:00' },
];
const http = createServer(async (req, res) => {
  const json = (code, value) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(value));
  };
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/backoffice/user/info') {
    return json(200, { usrNo: 1, userNm: '테스트', loginId: 'test', usrGradeCd: 'ADMIN' });
  }
  if (url.pathname === '/api/admin/menu/list') return json(200, []);
  if (url.pathname === '/api/admin/common/code') return json(200, []);
  if (url.pathname === '/api/admin/board/list') return json(200, { list: [], totalCount: 0 });
  if (url.pathname === '/api/admin/app/list' && req.method === 'GET') {
    assert.equal(req.headers.authorization, 'Bearer harness-token');
    return json(200, records);
  }
  if (url.pathname === '/api/admin/app/save' && req.method === 'POST') {
    assert.equal(req.headers.authorization, 'Bearer harness-token');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    saves.push(payload);
    const saved = { ...payload, appId: payload.appId ?? (records.length + 1) };
    const index = records.findIndex(item => item.appId === saved.appId);
    if (index >= 0) records[index] = saved;
    else records.push(saved);
    return json(200, saved);
  }
  if (url.pathname === '/api/admin/app/policy/list' && req.method === 'GET') {
    assert.equal(req.headers.authorization, 'Bearer harness-token');
    return json(200, documents);
  }
  if (url.pathname === '/api/admin/app/policy/save' && req.method === 'POST') {
    assert.equal(req.headers.authorization, 'Bearer harness-token');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    policySaves.push(payload);
    const saved = { ...payload, appName: records.find(item => item.appId === payload.appId).appName, updatedAt: '2026-12-24T12:00:00' };
    const index = documents.findIndex(item => item.appId === saved.appId && item.documentType === saved.documentType);
    if (index >= 0) documents[index] = saved;
    else documents.push(saved);
    return json(200, saved);
  }
  json(404, { message: 'mock endpoint not found: ' + url.pathname });
});

async function saveWithAlert(page, expected) {
  const shown = page.waitForEvent('dialog').then(async dialog => {
    try {
      assert.equal(dialog.type(), 'alert');
      assert.match(dialog.message(), expected);
    } finally {
      await dialog.accept();
    }
  });
  await Promise.all([shown, page.getByRole('button', { name: '저장', exact: true }).click()]);
}

async function main() {
  await new Promise(resolve => http.listen(3038, '127.0.0.1', resolve));
  const child = spawn(process.execPath, [
    require.resolve('next/dist/bin/next'),
    'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3037',
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BACKEND_URL: 'http://127.0.0.1:3038', NEXT_TELEMETRY_DISABLED: '1' },
    windowsHide: true,
  });
  child.stdout.on('data', chunk => process.stdout.write(chunk));
  child.stderr.on('data', chunk => process.stderr.write(chunk));
  let browser;
  try {
    const baseUrl = 'http://127.0.0.1:3037';
    for (let attempt = 0; attempt < 90; attempt += 1) {
      try {
        if ((await fetch(baseUrl + '/healthcheck')).ok) break;
      } catch {}
      if (attempt === 89) throw new Error('Next dev does not respond');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    const unauth = await fetch(baseUrl + '/admin/app/list', { redirect: 'manual' });
    assert.equal(unauth.status, 307);
    assert.ok(unauth.headers.get('location').endsWith('/login'));
    browser = await chromium.launch({
      executablePath: process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true,
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 850 } });
    await context.route('**/*', async route => {
      if (route.request().url().startsWith(baseUrl)) await route.continue();
      else await route.abort();
    });
    await context.addCookies([
      { name: 'accessToken', value: 'harness-token', url: baseUrl },
      { name: 'usrNo', value: '1', url: baseUrl },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    await page.goto(baseUrl + '/admin/app/list');
    await page.getByRole('button', { name: /꾸깃냥/ }).waitFor();
    await page.getByRole('button', { name: '신규 등록' }).click();
    assert.equal(await page.locator('#displayYn').inputValue(), 'N');
    assert.equal(await page.locator('#releaseYn').inputValue(), 'N');
    assert.equal(await page.locator('#appCode').count(), 0);
    await page.locator('#appName').fill('하루뉴스');
    await page.locator('#appDescription').fill('오늘의 뉴스 요약');
    await page.locator('#displayYn').selectOption('Y');
    await page.locator('#privacyUrl').fill('http://example.com/privacy');
    await page.locator('#termsUrl').fill('https://example.com/terms');
    await saveWithAlert(page, /정책 링크/);
    assert.equal(saves.length, 0);
    await page.locator('#privacyUrl').fill('http://front.xodud1202.kro.kr/harunews/privacy');
    await page.locator('#termsUrl').fill('http://front.xodud1202.kro.kr/harunews/terms');
    await page.locator('#storeUrl').fill('http://front.xodud1202.kro.kr/play');
    await saveWithAlert(page, /스토어 링크/);
    assert.equal(saves.length, 0);
    await page.locator('#storeUrl').fill('https://play.google.com/store/apps/details?id=test');
    await page.locator('#androidTestUrl').fill('https://user:pass@example.test/android');
    await saveWithAlert(page, /테스트 주소/);
    assert.equal(saves.length, 0);
    await page.locator('#androidTestUrl').fill('https://example.test/android');
    await page.locator('#webTestUrl').fill('http://example.test/web');
    assert.equal(await page.getByRole('link', { name: 'Android 링크 열기 ↗' }).getAttribute('href'), 'https://example.test/android');
    assert.equal(await page.getByRole('link', { name: '웹 링크 열기 ↗' }).getAttribute('href'), 'http://example.test/web');
    await page.locator('#sortOrder').fill('2');
    // Browser canvas-generated PNG avoids assumptions about fixture validity.
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 100; canvas.height = 100;
      const context = canvas.getContext('2d');
      context.fillStyle = '#004488'; context.fillRect(0, 0, 100, 100);
      return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('#appIcon').setInputFiles({ name: 'icon.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.locator('form img[alt="하루뉴스 아이콘"]').waitFor();
    await saveWithAlert(page, /^저장되었습니다\.$/);
    assert.equal(saves.length, 1);
    assert.equal(saves[0].displayYn, 'Y');
    assert.equal(saves[0].releaseYn, 'N');
    assert.equal(saves[0].androidTestUrl, 'https://example.test/android');
    assert.equal(saves[0].webTestUrl, 'http://example.test/web');
    assert.equal(saves[0].appId, null);
    assert.equal(saves[0].privacyUrl, 'http://front.xodud1202.kro.kr/harunews/privacy');
    assert.equal(saves[0].termsUrl, 'http://front.xodud1202.kro.kr/harunews/terms');
    assert.equal(saves[0].storeUrl, 'https://play.google.com/store/apps/details?id=test');
    assert.ok(saves[0].iconDataUrl.startsWith('data:image/png;base64,'));
    assert.ok(Buffer.from(saves[0].iconDataUrl.split(',')[1], 'base64').length <= 256 * 1024);
    assert.equal(await page.locator('#appCode').count(), 0);
    assert.equal(Object.hasOwn(saves[0], 'appCode'), false);
    assert.match(await page.locator('tbody > tr').first().innerText(), /하루뉴스/);
    await page.locator('#releaseYn').selectOption('Y');
    await page.locator('#displayYn').selectOption('Y');
    await page.locator('#privacyUrl').fill('');
    await page.locator('#termsUrl').fill('');
    assert.equal(await page.locator('#androidTestUrl').inputValue(), 'https://example.test/android');
    await page.locator('#webTestUrl').fill('');
    await page.getByRole('button', { name: '제거', exact: true }).click();
    await saveWithAlert(page, /^저장되었습니다\.$/);
    assert.equal(saves.length, 2);
    assert.equal(saves[1].appId, 2);
    assert.equal(Object.hasOwn(saves[1], 'appCode'), false);
    assert.equal(saves[1].displayYn, 'Y');
    assert.equal(saves[1].releaseYn, 'Y');
    assert.equal(saves[1].iconDataUrl, null);
    assert.equal(saves[1].privacyUrl, null);
    assert.equal(saves[1].termsUrl, null);
    assert.equal(saves[1].androidTestUrl, 'https://example.test/android');
    assert.equal(saves[1].webTestUrl, null);
    await page.getByRole('button', { name: '새로고침', exact: false }).click();
    await page.getByRole('button', { name: /하루뉴스/ }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: /하루뉴스/ }).click();
    await page.locator('#appName').waitFor();
    // The responsive table is horizontally scrollable inside its card, not the whole page.
    assert.ok(await page.locator('.table-responsive').evaluate(el => el.clientWidth <= el.parentElement.clientWidth));
    assert.equal(await page.locator('#privacyUrl').inputValue(), '');
    assert.equal(await page.locator('#privacyUrl').getAttribute('required'), null);
    assert.equal(await page.locator('#termsUrl').getAttribute('required'), null);
    await page.getByText('자동 URL: https://front.xodud1202.kro.kr/privacy/2', { exact: false }).waitFor();
    await page.getByText('자동 URL: https://front.xodud1202.kro.kr/terms/2', { exact: false }).waitFor();
    // Small viewport: save from the bottom with the page title out of view.
    await page.locator('#appDescription').fill('모바일 스크롤 저장');
    const saveButton = page.getByRole('button', { name: '저장', exact: true });
    await saveButton.scrollIntoViewIfNeeded();
    assert.ok(await page.locator('.page-header').evaluate(el => el.getBoundingClientRect().bottom <= 0));
    await saveWithAlert(page, /^저장되었습니다\.$/);
    assert.equal(saves.length, 3);
    assert.equal(saves[2].appId, 2);
    assert.equal(saves[2].description, '모바일 스크롤 저장');
    assert.equal(await page.locator('#appDescription').inputValue(), '모바일 스크롤 저장');
    assert.equal(await saveButton.isDisabled(), true);
    const policyUnauth = await fetch(baseUrl + '/admin/app/privacyAndTerms', { redirect: 'manual' });
    assert.equal(policyUnauth.status, 307);
    await page.setViewportSize({ width: 1440, height: 950 });
    // Capture the actual general-board editor toolbar and height for parity.
    await page.goto(baseUrl + '/board/normal/list');
    await page.getByRole('button', { name: '등록', exact: true }).click();
    const boardRich = page.locator('[role="dialog"] .board-editor .ql-editor');
    await boardRich.waitFor();
    const toolbarControls = async selector => page.locator(selector + ' .ql-toolbar button, ' + selector + ' .ql-toolbar select')
      .evaluateAll(els => els.map(el => [...el.classList].find(c => c.startsWith('ql-'))).filter(Boolean));
    const boardToolbar = await toolbarControls('[role="dialog"] .board-editor');
    const boardHeight = await boardRich.evaluate(el => el.getBoundingClientRect().height);
    assert.ok(boardToolbar.includes('ql-image'));
    assert.ok(boardToolbar.includes('ql-code-block'));
    await page.getByRole('button', { name: '닫기', exact: true }).last().click();
    await page.goto(baseUrl + '/admin/app/privacyAndTerms');
    await page.getByRole('button', { name: '꾸깃냥 개인정보처리방침 수정' }).waitFor();
    await page.getByText('등록된 문서 2건', { exact: false }).waitFor();
    await page.getByRole('button', { name: '꾸깃냥 개인정보처리방침 수정' }).click();
    assert.equal(await page.locator('#policyFormat').count(), 0);
    const rich = page.locator('#policyRichEditor .ql-editor');
    await rich.waitFor();
    assert.match(await rich.innerText(), /첫 문단\s+둘째 문단/);
    assert.equal(await rich.evaluate(el => el.getBoundingClientRect().height), boardHeight);
    assert.deepEqual(await toolbarControls('#policyRichEditor'),
      boardToolbar.filter(control => !['ql-color', 'ql-background', 'ql-align', 'ql-image'].includes(control)));
    assert.equal(await page.locator('#policyContent').count(), 0);
    assert.equal(await page.locator('#policyRichEditor .ql-toolbar .ql-image, #policyRichEditor .ql-toolbar .ql-video').count(), 0);
    // Rich editor loading must not normalize the draft's original source.
    await page.getByRole('button', { name: 'HTML 소스', exact: true }).click();
    assert.equal(await page.locator('#policyContent').inputValue(), '<p>첫 문단</p><p>둘째 문단</p>');
    await page.getByRole('button', { name: '시각 편집', exact: true }).click();
    await rich.waitFor();
    await page.getByRole('button', { name: '미리보기', exact: true }).click();
    assert.match(await page.getByTestId('policy-preview').innerText(), /첫 문단\s+둘째 문단/);
    await page.locator('#policyTitle').fill('꾸깃냥 개인정보 처리방침 수정');
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '저장되었습니다.' }).waitFor();
    assert.equal(policySaves.length, 1);
    assert.equal(policySaves[0].content, '<p>첫 문단</p><p>둘째 문단</p>');
    assert.equal(policySaves[0].appId, 1);
    assert.equal(policySaves[0].documentType, 'PRIVACY');
    await page.locator('#appFilter').selectOption('2');
    await page.getByText('등록된 문서 0건', { exact: false }).waitFor();
    await page.getByRole('button', { name: '신규 등록' }).click();
    assert.equal(await page.locator('#policyAppId').inputValue(), '2');
    await page.locator('#policyTitle').fill('하루뉴스 개인정보처리방침');
    // Verify real user typing and bullet formatting through the rich editor.
    await rich.waitFor();
    await rich.click();
    await rich.pressSequentially('list item');
    await page.locator('#policyRichEditor .ql-toolbar button.ql-list[value="bullet"]').click();
    await page.getByRole('button', { name: 'HTML 소스', exact: true }).click();
    assert.match(await page.locator('#policyContent').inputValue(), /<ul>\s*<li>list(?: |&nbsp;)item<\/li>\s*<\/ul>/i);
    const html = '<h2>제목</h2><p>정상 내용 <a href="javascript:alert(1)" onclick="window.__previewDanger=1">링크</a></p><scr' + 'ipt>window.__previewDanger=1</scr' + 'ipt><img src="https://invalid.example/image.png" onerror="window.__previewDanger=1">';
    await page.locator('#policyContent').fill(html);
    await page.getByRole('button', { name: '미리보기', exact: true }).click();
    const preview = page.getByTestId('policy-preview');
    assert.match(await preview.innerText(), /정상 내용/);
    assert.equal(await preview.locator('script,img,a,[onclick],[onerror]').count(), 0);
    assert.equal(await page.evaluate(() => window.__previewDanger), undefined);
    // Only save ordinary HTML in the mock backend.
    await page.locator('#policyContent').fill('<p>새 개인정보처리방침</p>');
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '저장되었습니다.' }).waitFor();
    assert.equal(policySaves.length, 2);
    await rich.waitFor();
    assert.equal(await page.locator('#policyContent').count(), 0);
    assert.match(await rich.innerText(), /새 개인정보처리방침/);
    assert.equal(policySaves[1].appId, 2);
    assert.equal(policySaves[1].documentType, 'PRIVACY');
    assert.equal(Object.hasOwn(policySaves[0], 'contentFormat'), false);
    assert.equal(Object.hasOwn(policySaves[1], 'contentFormat'), false);
    await page.getByText('등록된 문서 1건', { exact: false }).waitFor();
    await page.getByRole('button', { name: '신규 등록' }).click();
    await page.getByText('이미 등록된 문서입니다.', { exact: false }).waitFor();
    assert.equal(await page.getByRole('button', { name: '저장', exact: true }).isDisabled(), true);
    await page.getByRole('button', { name: '기존 문서 수정' }).click();
    await rich.waitFor();
    assert.match(await rich.innerText(), /새 개인정보처리방침/);
    await page.getByRole('button', { name: 'HTML 소스', exact: true }).click();
    assert.equal(await page.locator('#policyContent').inputValue(), '<p>새 개인정보처리방침</p>');
    await page.locator('#appFilter').selectOption('');
    await page.getByText('등록된 문서 3건', { exact: false }).waitFor();
    console.log('PASS: anonymous redirect; BO catalog create/edit, image upload and optional policy URLs; policy all/app filter, shared general-board Quill toolbar/height, rich default after source save, semantic bullets, HTML source preservation and inert preview, new registration/edit and duplicate guard.');
  } finally {
    if (browser) await browser.close();
    child.kill();
    http.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
