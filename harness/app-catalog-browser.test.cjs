const { strict: assert } = require('node:assert');
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const base = {
  appId: 1,
  appCode: 'kkugit',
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
    if (payload.appCode === 'kkugit' && payload.appId === null) return json(400, {message: '이미 등록된 앱 코드입니다.'});
    const saved = { ...payload, appId: payload.appId ?? (records.length + 1) };
    const index = records.findIndex(item => item.appId === saved.appId);
    if (index >= 0) records[index] = saved;
    else records.push(saved);
    return json(200, saved);
  }
  json(404, { message: 'mock endpoint not found: ' + url.pathname });
});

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
    await page.locator('#appCode').fill('harunews');
    await page.locator('#appName').fill('하루뉴스');
    await page.locator('#appDescription').fill('오늘의 뉴스 요약');
    await page.locator('#displayYn').selectOption('Y');
    await page.locator('#privacyUrl').fill('http://example.com/privacy');
    await page.locator('#termsUrl').fill('https://example.com/terms');
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: '정책 링크' }).waitFor();
    assert.equal(saves.length, 0);
    await page.locator('#privacyUrl').fill('http://front.xodud1202.kro.kr/harunews/privacy');
    await page.locator('#termsUrl').fill('http://front.xodud1202.kro.kr/harunews/terms');
    await page.locator('#storeUrl').fill('http://front.xodud1202.kro.kr/play');
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: '스토어 링크' }).waitFor();
    assert.equal(saves.length, 0);
    await page.locator('#storeUrl').fill('https://play.google.com/store/apps/details?id=test');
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
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '저장되었습니다.' }).waitFor();
    assert.equal(saves.length, 1);
    assert.equal(saves[0].displayYn, 'Y');
    assert.equal(saves[0].releaseYn, 'N');
    assert.equal(saves[0].appId, null);
    assert.equal(saves[0].privacyUrl, 'http://front.xodud1202.kro.kr/harunews/privacy');
    assert.equal(saves[0].termsUrl, 'http://front.xodud1202.kro.kr/harunews/terms');
    assert.equal(saves[0].storeUrl, 'https://play.google.com/store/apps/details?id=test');
    assert.ok(saves[0].iconDataUrl.startsWith('data:image/png;base64,'));
    assert.ok(Buffer.from(saves[0].iconDataUrl.split(',')[1], 'base64').length <= 256 * 1024);
    assert.equal(await page.locator('#appCode').evaluate(el => el.readOnly), true);
    assert.match(await page.locator('tbody > tr').first().innerText(), /하루뉴스/);
    await page.locator('#releaseYn').selectOption('Y');
    await page.locator('#displayYn').selectOption('N');
    await page.locator('#privacyUrl').fill('');
    await page.locator('#termsUrl').fill('');
    await page.getByRole('button', { name: '제거', exact: true }).click();
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '저장되었습니다.' }).waitFor();
    assert.equal(saves.length, 2);
    assert.equal(saves[1].appId, 2);
    assert.equal(saves[1].displayYn, 'N');
    assert.equal(saves[1].releaseYn, 'Y');
    assert.equal(saves[1].iconDataUrl, null);
    assert.equal(saves[1].privacyUrl, '');
    assert.equal(saves[1].termsUrl, '');
    await page.getByRole('button', { name: '새로고침', exact: false }).click();
    await page.getByRole('button', { name: /하루뉴스/ }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: /하루뉴스/ }).click();
    await page.locator('#appName').waitFor();
    // The responsive table is horizontally scrollable inside its card, not the whole page.
    assert.ok(await page.locator('.table-responsive').evaluate(el => el.clientWidth <= el.parentElement.clientWidth));
    console.log('PASS: anonymous redirect; creating and editing through actual BO route; PNG upload and removal; sort; independent visibility/release; first-party HTTP policy and HTTPS store URL validation; refresh/mobile.');
  } finally {
    if (browser) await browser.close();
    child.kill();
    http.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
