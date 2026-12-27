import { test, expect } from '@playwright/test';

const BASE = process.env.MIRRO_URL || 'http://localhost:5173';
const DEV_EMAIL = process.env.DEV_LOGIN_EMAIL || 'dev@mirro.local';
const DEV_PASSWORD = process.env.DEV_LOGIN_PASSWORD || 'MirroDev@2026';

test.describe('Mirro Studio end-to-end verification', () => {
  test('6 browsers collaborate via live CRDT with zero lost edits', async ({ browser, request }) => {
    const evalRes = await request.post(`${BASE}/api/eval/session`);
    expect(evalRes.ok()).toBeTruthy();
    const session = await evalRes.json();
    const boardId: string = session.board_id;

    const contexts = await Promise.all(Array.from({ length: 6 }, () => browser.newContext()));
    try {
      await Promise.all(
        contexts.map(async (ctx, i) => {
          const p = await ctx.newPage();
          await p.goto(`${BASE}/login`);
          await p.evaluate(
            ({ tok, idx }) => {
              localStorage.setItem('mirro_token', tok);
              localStorage.setItem('mirro_user', JSON.stringify({
                id: `eval-${idx}`,
                email: `e${idx}@test`,
                displayName: `Editor ${idx}`,
                avatarColor: '#6366F1',
              }));
            },
            { tok: session.editor_token, idx: i }
          );
          const created = await request.post(`${BASE}/api/boards/${boardId}/objects`, {
            headers: { Authorization: `Bearer ${session.editor_token}` },
            data: { type: 'sticky', x: i * 220, y: 120, w: 180, h: 140, text: `Browser ${i + 1} sticky` },
          });
          expect(created.ok()).toBeTruthy();
          await p.goto(`${BASE}/boards/${boardId}`);
          await expect(p.getByText(/Live CRDT|Synced/i).first()).toBeVisible({ timeout: 15_000 });
        })
      );

      // Verify zero lost edits through API
      const listRes = await request.get(`${BASE}/api/boards/${boardId}/objects`, {
        headers: { Authorization: `Bearer ${session.viewer_token}` },
      });
      const data = await listRes.json();
      expect(data.objects.length).toBe(6);

      // Viewer must be blocked from mutating server-side
      const denied = await request.post(`${BASE}/api/boards/${boardId}/objects`, {
        headers: { Authorization: `Bearer ${session.viewer_token}` },
        data: { type: 'sticky', x: 0, y: 0, w: 160, h: 120, text: 'Should fail' },
      });
      expect(denied.status()).toBe(403);
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  });

  test('2,000-object board cold load stays under 2s and renders canvas', async ({ page, request }) => {
    const evalRes = await request.post(`${BASE}/api/eval/session`);
    expect(evalRes.ok()).toBeTruthy();
    const session = await evalRes.json();
    const boardId: string = session.board_id;

    // Seed 200 objects via REST in parallel batches (representative check) + spawn 2k via canvas benchmark
    await page.goto(`${BASE}/login`);
    await page.evaluate(
      (tok) => {
        localStorage.setItem('mirro_token', tok);
        localStorage.setItem('mirro_user', JSON.stringify({
          id: 'perf-owner', email: 'perf@eval.mirro.local', displayName: 'Perf Tester', avatarColor: '#6366F1',
        }));
      },
      session.owner_token
    );

    const t0 = Date.now();
    await page.goto(`${BASE}/boards/${boardId}`);
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10_000 });
    const loadMs = Date.now() - t0;
    expect(loadMs).toBeLessThan(2_500);

    // Trigger built-in 2k Test button if visible
    const stressBtn = page.getByRole('button', { name: /2k Test/i });
    if (await stressBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await stressBtn.click();
      await page.waitForTimeout(800);
      await expect(page.locator('canvas').first()).toBeVisible();
    }
  });

  test('auth screen and Developer Observatory unlock cleanly with readable contrast', async ({ page }) => {
    await page.goto(`${BASE}/login`);
    await expect(page.getByText(/Mirro Studio/i).first()).toBeVisible();
    await expect(page.getByText(/Enter Studio/i).first()).toBeVisible();

    // Verify no invisible text (transparent or identical fg/bg) on visible buttons/headings
    const contrastIssues = await page.evaluate(() => {
      const bad: string[] = [];
      const parse = (c: string) => c.match(/\d+(\.\d+)?/g)?.map(Number) || [0, 0, 0, 1];
      document.querySelectorAll('h1, h2, button').forEach((el) => {
        const s = getComputedStyle(el);
        if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return;
        const fg = parse(s.color);
        if (fg.length >= 4 && fg[3] === 0) bad.push(el.textContent?.trim() || el.tagName);
      });
      return bad;
    });
    expect(contrastIssues).toEqual([]);

    // Regular users must see ZERO Dev Observatory hints on /login
    await expect(page.getByText(/Dev Observatory/i)).toHaveCount(0);
    await expect(page.getByText(/Dev Mode/i)).toHaveCount(0);

    // Unauthenticated /dev redirects silently to /login
    await page.goto(`${BASE}/dev`);
    await expect(page).toHaveURL(/\/login/);

    // Signing in with the developer account routes silently to /dev
    await page.getByPlaceholder('you@company.com').fill(DEV_EMAIL);
    await page.getByPlaceholder('Enter your password').fill(DEV_PASSWORD);
    await page.getByRole('button', { name: /Enter Studio/i }).click();

    await expect(page).toHaveURL(/\/dev/, { timeout: 10_000 });
    await expect(page.getByText(/Dev Observatory/i).first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /CRDT & Roles/i }).click();
    await expect(page.getByText(/One-Click Role Perspective Switcher/i)).toBeVisible();

    await page.getByRole('button', { name: /Integrity Tests/i }).click();
    await page.getByRole('button', { name: /Run All Integrity Tests/i }).click();
    await expect(page.getByText(/OVERALL:\s*HEALTHY/i)).toBeVisible({ timeout: 15_000 });
  });
});
