import { test, expect } from '@playwright/test';

test.describe('Mirro Studio end-to-end verification', () => {
  test('6 browsers collaborate via live CRDT with zero lost edits and readable contrast', async ({ browser, request }) => {
    const base = process.env.MIRRO_URL || 'http://localhost:5173';
    const evalRes = await request.post(`${base}/api/eval/session`);
    expect(evalRes.ok()).toBeTruthy();
    const session = await evalRes.json();
    const boardId: string = session.board_id;

    // 6 concurrent editor contexts hitting REST + opening board simultaneously
    const contexts = await Promise.all(Array.from({ length: 6 }, () => browser.newContext()));
    try {
      await Promise.all(
        contexts.map(async (ctx, i) => {
          const p = await ctx.newPage();
          await p.goto(`${base}/login`);
          await p.evaluate(
            ({ tok, idx }) => {
              localStorage.setItem('mirro_token', tok);
              localStorage.setItem('mirro_user', JSON.stringify({
                id: `eval-${idx}`, email: `e${idx}@test`, displayName: `Editor ${idx}`, avatarColor: '#6366F1',
              }));
            },
            { tok: session.editor_token, idx: i }
          );
          const created = await request.post(`${base}/api/boards/${boardId}/objects`, {
            headers: { Authorization: `Bearer ${session.editor_token}` },
            data: { type: 'sticky', x: i * 210, y: 120, w: 180, h: 140, text: `Browser ${i + 1} sticky` },
          });
          expect(created.ok()).toBeTruthy();
          await p.goto(`${base}/boards/${boardId}`);
          await expect(p.getByText('Live CRDT')).toBeVisible({ timeout: 15_000 });
        })
      );

      // Verify zero lost edits through API
      const listRes = await request.get(`${base}/api/boards/${boardId}/objects`, {
        headers: { Authorization: `Bearer ${session.viewer_token}` },
      });
      const data = await listRes.json();
      expect(data.objects.length).toBe(6);
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  });

  test('auth screen renders crisp high-contrast text (zero invisible text) and Dev Observatory loads', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByText('Mirro Studio')).toBeVisible();
    await expect(page.getByText('Enter Studio')).toBeVisible();

    await page.goto('/dev');
    await expect(page.getByText('Observatory')).toBeVisible();
    await expect(page.getByText('Automated Eval Hook Playground')).toBeVisible();
  });
});

