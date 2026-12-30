const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const app = {
  appId: 1, appName: '꾸깃냥', description: '', iconDataUrl: null,
  privacyUrl: null, termsUrl: null, storeUrl: null, androidTestUrl: null, webTestUrl: null,
  displayYn: 'Y', releaseYn: 'Y', sortOrder: 1,
};
const storeUrl = 'https://play.google.com/store/apps/details?id=com.kkugitnyang.game';
let mode = 'normal', saveCalls = 0, applied = 0, authChecks = 0;

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const token = req.headers.authorization;
  const json = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (path === '/api/backoffice/user/info') return json(200, { usrNo: 1, userNm: '테스트', loginId: 'test', usrGradeCd: 'ADMIN' });
  if (path === '/api/admin/menu/list') return json(200, []);
  if (path === '/api/token/backoffice/access-token') {
    if (token === 'Bearer harness-token') authChecks++;
    if (mode === 'network') return json(503, { message: '서비스 연결 오류' });
    if (!token || mode.startsWith('expired') || mode === 'concurrent') return json(401, { resultCode: 'INVALID_REFRESH_TOKEN' });
    return json(200, { accessToken: mode === 'renew' ? 'renewed-token' : 'harness-token', usrNo: 1 });
  }
  if (path === '/api/admin/app/list' || path === '/api/admin/app/policy/list') {
    if (mode === 'concurrent') return json(403, {});
    return json(200, path.endsWith('policy/list') ? [] : [app]);
  }
  if (path === '/api/admin/app/save' && req.method === 'POST') {
    saveCalls++;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (mode === 'expired401') return json(401, {});
    if (mode === 'expired403' || mode === 'network') return json(403, {});
    if (mode === 'permission') return json(403, { message: '저장 권한이 없습니다.' });
    if (mode === 'validation') return json(400, { message: '입력값을 확인해 주세요.' });
    if (mode === 'server') return json(500, {});
    if (mode === 'renew' && token !== 'Bearer renewed-token') return json(403, {});
    assert.equal(payload.storeUrl, storeUrl);
    applied++;
    return json(200, payload);
  }
  return json(404, {});
});

async function main() {
  await new Promise(resolve => server.listen(3048, '127.0.0.1', resolve));
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--webpack', '--hostname', '127.0.0.1', '--port', '3047'], {
    env: { ...process.env, BACKEND_URL: 'http://127.0.0.1:3048', NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  child.stdout.on('data', chunk => process.stdout.write(chunk));
  child.stderr.on('data', chunk => process.stderr.write(chunk));
  const root = 'http://127.0.0.1:3047';
  let browser;
  try {
    for (let i = 0; i < 90; i++) {
      try { if ((await fetch(root + '/healthcheck')).ok) break; } catch {}
      if (i === 89) throw new Error('Next dev did not start');
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    async function contextForCase() {
      const context = await browser.newContext();
      await context.route('**/*', route => route.request().url().startsWith(root) ? route.continue() : route.abort());
      await context.addCookies([
        { name: 'accessToken', value: 'harness-token', url: root },
        { name: 'usrNo', value: '1', url: root },
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const alerts = [];
      page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.accept(); });
      return { context, page, alerts };
    }
    for (const scenario of ['expired401', 'expired403', 'renew', 'permission', 'network', 'validation', 'server']) {
      mode = 'normal'; saveCalls = 0; applied = 0; authChecks = 0;
      const { context, page, alerts } = await contextForCase();
      try {
        await page.goto(root + '/admin/app/list');
        await page.getByRole('button', { name: /꾸깃냥/ }).click();
        await page.locator('#storeUrl').fill(storeUrl);
        mode = scenario;
        const resultDialog = page.waitForEvent('dialog');
        await page.getByRole('button', { name: '저장', exact: true }).click();
        await resultDialog;
        if (scenario.startsWith('expired')) {
          await page.waitForURL('**/login');
          await page.getByRole('heading', { name: '로그인' }).waitFor();
          assert.deepEqual(alerts, ['로그인 세션이 만료되었습니다.']);
          assert.equal(saveCalls, 1);
          assert.equal(applied, 0);
          assert.equal(authChecks, 1);
          assert.ok(!(await context.cookies()).some(c => c.name === 'accessToken' || c.name === 'usrNo'));
        } else if (scenario === 'renew') {
          assert.equal(saveCalls, 2);
          assert.equal(applied, 1);
          assert.equal(authChecks, 1);
          assert.deepEqual(alerts, ['저장되었습니다.']);
          assert.equal((await context.cookies()).find(c => c.name === 'accessToken')?.value, 'renewed-token');
        } else {
          assert.ok(page.url().endsWith('/admin/app/list'));
          const expected = { permission: '저장 권한이 없습니다.', network: '서비스 연결 오류', validation: '입력값을 확인해 주세요.', server: '앱 정보를 저장하지 못했습니다.' };
          assert.deepEqual(alerts, [expected[scenario]]);
          assert.equal(await page.locator('#storeUrl').inputValue(), storeUrl);
          assert.equal(saveCalls, 1);
          assert.equal(applied, 0);
          assert.equal(authChecks, ['permission', 'network'].includes(scenario) ? 1 : 0);
          assert.equal(await page.getByRole('button', { name: '저장', exact: true }).isEnabled(), true);
        }
        console.log('PASS session scenario:', scenario);
      } finally { await context.close(); }
    }
    mode = 'concurrent'; authChecks = 0;
    const { context, page, alerts } = await contextForCase();
    try {
      await page.goto(root + '/admin/app/privacyAndTerms');
      await page.waitForURL('**/login');
      await page.getByRole('heading', { name: '로그인' }).waitFor();
      assert.deepEqual(alerts, ['로그인 세션이 만료되었습니다.']);
      assert.equal(authChecks, 1);
      console.log('PASS concurrent authenticated requests: one alert and one authenticated refresh');
    } finally { await context.close(); }
    console.log('PASS: eight session-expiry browser scenarios');
  } finally {
    if (browser) await browser.close();
    child.kill();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
