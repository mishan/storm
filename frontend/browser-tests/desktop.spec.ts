import {Locator} from '@playwright/test';
import {readFileSync} from 'fs';
import {expect, Storm, test} from './storm';

test('Remove pressed over and over removes once', async ({storm, page, deluge}) => {
  deluge.delay = 50;
  await storm.card('1').getByRole('button', {name: /^Remove/}).click();
  const button = await storm.panel.getByRole('button', {name: 'Remove With Data'}).boundingBox();
  for (let press = 0; press < 6; press++) {
    await page.mouse.click(button.x + 20, button.y + button.height - 5);
    await page.waitForTimeout(30);
  }
  await expect(storm.card('1')).toHaveCount(0);
  expect(deluge.calls).toEqual(['DELETE torrent/1 true']);
});

test('pausing all leaves a newer selection alone', async ({storm, page, deluge}) => {
  deluge.delay = 500;
  await page.getByRole('button', {name: 'Pause all shown'}).click();
  await storm.checkbox('1').click();
  await expect.poll(() => deluge.calls.length).toBe(1);
  await storm.poll();
  await storm.expectSelected('1');
});

test('a mouse selects by the checkbox, then anywhere', async ({storm}) => {
  await storm.title('1').click({delay: 700});
  await storm.expectSelected();
  await storm.checkbox('1').click();
  await storm.card('3').click({position: {x: 300, y: 20}});
  await storm.expectSelected('1', '3');
});

test.describe('by keyboard', () => {
  const focused = (storm: Storm) => storm.page.locator(':focus');

  test('a remove panel takes the focus, but not on what removes', async ({storm, page, deluge}) => {
    const remove = storm.card('1').getByRole('button', {name: /^Remove/});
    await remove.focus();
    await page.keyboard.press('Enter');
    await expect(storm.panel).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(focused(storm)).toHaveText('Remove');
    await page.keyboard.press('Escape');
    await expect(storm.panel).toHaveCount(0);
    await expect(remove).toBeFocused();
    expect(deluge.calls).toEqual([]);
  });

  test('the label opens its dialog, and has the focus back after', async ({storm, page}) => {
    await storm.label('4').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', {name: 'Edit Label'})).toBeVisible();
    await expect(storm.dialog.getByLabel('Label', {exact: true})).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(storm.dialog).toHaveCount(0);
    await expect(storm.label('4')).toBeFocused();
  });

  test('selecting is announced, locks the labels, and gives the focus back', async ({storm, page}) => {
    await storm.checkbox('2').focus();
    await page.keyboard.press('Space');
    await expect(page.getByRole('status').filter({hasText: '1 selected'})).toHaveCount(1);
    await expect(storm.label('4')).toBeDisabled();
    await storm.bar.getByTitle('Cancel').focus();
    await page.keyboard.press('Enter');
    await expect(storm.checkbox('2')).toBeFocused();
  });

  test('the focus always shows', async ({storm, page}) => {
    for (let stop = 0; stop < 14; stop++) {
      await page.keyboard.press('Tab');
      await expect(focused(storm)).toHaveCSS('outline-style', 'solid');
    }
  });
});

test('sorts, filters, and goes back', async ({storm, page}) => {
  const order = () => page.locator('t-torrent').evaluateAll(cards => cards.map(c => c.getAttribute('data-hash')).join(''));
  await page.getByLabel('Sort by').selectOption('Size');
  await expect.poll(order).toBe('125346');
  await page.getByRole('button', {name: 'Sort ascending'}).click();
  await expect.poll(order).toBe('643521');
  await page.getByLabel('Sort by').selectOption('Sort by');
  // At once, and not only when the list is next fetched
  expect(await order()).toBe('123456');

  await page.getByLabel('State').selectOption('Paused');
  await expect.poll(order).toBe('4');
  await page.setViewportSize({width: 412, height: 800});
  await page.getByRole('button', {name: 'Sort and filter'}).click();
  await expect(page.getByLabel('State').locator(':checked')).toHaveText('Paused');
});

test('adds a torrent with options that Deluge can take', async ({storm, page, deluge}) => {
  await page.getByPlaceholder('Search or Torrent URL').fill('magnet:?xt=urn:btih:abc');
  await page.locator('t-torrent-search').getByRole('button', {name: 'Add torrent'}).click();
  await storm.dialog.getByText('Torrent Options').click();

  await storm.dialog.getByLabel('Max Download Speed').fill('1.5');
  await storm.dialog.getByLabel('Max Upload Speed').fill('-5');
  await storm.dialog.getByLabel('Add Paused').check();
  await storm.dialog.getByLabel('Stop At Ratio').check();
  await storm.dialog.getByLabel('Stop Ratio').fill('1.5');
  await storm.dialog.getByLabel('Move Completed', {exact: true}).check();
  await storm.dialog.getByLabel('Moved Completed Path').fill('/elsewhere');
  await storm.dialog.getByLabel('Move Completed', {exact: true}).uncheck();

  const connections = storm.dialog.getByLabel('Max Connections');
  await connections.fill('50');
  await connections.hover();
  await page.mouse.wheel(0, 100);

  await storm.dialog.getByRole('button', {name: 'Add', exact: true}).click();
  await expect(storm.dialog).toHaveCount(0);
  expect(JSON.parse(deluge.calls[0].replace('POST torrents ', ''))).toEqual({
    Type: 'magnet',
    URI: 'magnet:?xt=urn:btih:abc',
    Options: {
      MaxDownloadSpeed: 2, MaxUploadSpeed: -1, MaxConnections: 50, AddPaused: true, StopAtRatio: true, StopRatio: 1.5,
      MoveCompleted: null, MoveCompletedPath: null,
    },
  });
});

test.describe('axe finds nothing wrong with', () => {
  const axe = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const screens: {[name: string]: (storm: Storm) => Promise<Locator>} = {
    'the list': async storm => storm.card('1'),
    'selecting': async storm => {
      await storm.checkbox('3').click();
      return storm.bar;
    },
    'a remove panel': async storm => {
      await storm.card('1').getByRole('button', {name: /^Remove/}).click();
      return storm.panel;
    },
    'the label dialog': async storm => {
      await storm.label('3').click();
      return storm.dialog;
    },
    'adding a torrent': async storm => {
      await storm.page.getByRole('button', {name: 'Add torrent'}).click();
      await storm.page.getByText('Magnet').click();
      await storm.dialog.getByText('Torrent Options').click();
      return storm.dialog.getByLabel('Max Connections');
    },
  };

  for (const [name, open] of Object.entries(screens)) {
    test(name, async ({storm, page}) => {
      await expect(await open(storm)).toBeVisible();
      // Colors are measured as they are, so not while something fades in
      await page.waitForTimeout(500);
      await page.evaluate(axe);
      const problems = await page.evaluate(async () => (await (window as any).axe.run()).violations
        .map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.html.slice(0, 120)).join('\n')}`));
      expect(problems).toEqual([]);
    });
  }
});
