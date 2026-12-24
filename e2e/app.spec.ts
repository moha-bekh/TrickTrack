import { expect, test, type Page } from '@playwright/test';

/** Une session d'exam sur l'ollie : 2 posés, 1 raté, puis fin. */
async function playSession(page: Page) {
  await page.goto('/#/trick/ollie/regular');
  await page.getByRole('button', { name: 'Session sur ce trick' }).click();
  await page.getByRole('button', { name: 'Passer l\'exam' }).click();
  const landed = page.getByRole('button', { name: 'POSÉ', exact: true });
  await landed.click();
  await expect(page.getByText('1/1')).toBeVisible();
  await landed.click();
  await expect(page.getByText('2/2')).toBeVisible();
  await page.getByRole('button', { name: 'RATÉ', exact: true }).click();
  await expect(page.getByText('2/3')).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await expect(page.getByRole('heading', { name: 'Session terminée' })).toBeVisible();
}

async function importFile(page: Page, content: string) {
  await page.goto('/#/more');
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(content) });
}

const backup = {
  format: 'tricktrack-backup',
  version: 5,
  exportedAt: 1,
  tricks: [{ id: 'ollie', name: 'Ollie importé', category: 'flat', level: 1, stances: ['regular'], custom: false, archived: false }],
  sessions: [],
  attempts: [],
  lands: [],
  reviews: [],
  focus: [],
  meta: [],
  spots: [],
};

test('session → essais → fin → bilan, gardés après rechargement', async ({ page }) => {
  await playSession(page);
  await expect(page.getByText('67%').first()).toBeVisible();
  await page.goto('/#/trick/ollie/regular');
  await page.reload();
  await expect(page.getByText('3 essais au total')).toBeVisible();
  await expect(page.locator('.recharts-surface').first()).toBeVisible(); // graphique chargé à la demande
});

test('import : un fichier abîmé est refusé, un bon import se défait', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await playSession(page);

  await importFile(page, JSON.stringify({ ...backup, tricks: [{ id: 'q' }] }));
  await expect(page.getByText('Sauvegarde abîmée : « tricks », ligne 1.')).toBeVisible();
  await page.goto('/#/trick/ollie/regular');
  await expect(page.getByText('3 essais au total')).toBeVisible();

  await importFile(page, JSON.stringify(backup));
  await expect(page.getByText('Import terminé.')).toBeVisible();
  await page.goto('/#/trick/ollie/regular');
  await expect(page.getByRole('heading', { name: 'Ollie importé' })).toBeVisible();

  await page.goto('/#/more');
  await page.getByRole('button', { name: 'Remettre les données d’avant l’import' }).click();
  await expect(page.getByText('Données remises.')).toBeVisible();
  await page.goto('/#/trick/ollie/regular');
  await expect(page.getByText('3 essais au total')).toBeVisible();
});

test('des données illisibles montrent l’écran de secours, d’où l’on revient à la copie', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await importFile(page, JSON.stringify(backup));
  await expect(page.getByText('Import terminé.')).toBeVisible();

  // Une ligne abîmée directement en base, comme en laissait passer l'ancien import.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('tricktrack');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('tricks', 'readwrite');
          tx.objectStore('tricks').put({ id: 'q' });
          tx.oncomplete = () => (open.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.goto('/#/');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oups, un trick raté' })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter mes données' }).click();
  expect((await download).suggestedFilename()).toMatch(/^tricktrack-.*\.json$/);
  await page.screenshot({ path: 'test-results/secours.png' });

  await page.getByRole('button', { name: 'Remettre les données d’avant l’import' }).click();
  await expect(page.getByRole('button', { name: 'Démarrer une session' })).toBeVisible();
});
