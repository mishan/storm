import {expect, test} from './storm';

const CORNER = {position: {x: 40, y: 20}};

test.describe('a long press', () => {
  test('selects, and letting go keeps it', async ({storm}) => {
    await storm.title('3').tap();
    await storm.expectSelected();
    await storm.hold(storm.title('3'));
    await storm.expectSelected('3');
  });

  test('on a label selects, and opens no dialog', async ({storm}) => {
    await storm.hold(storm.label('3'));
    await storm.expectSelected('3');
    await expect(storm.dialog).toHaveCount(0);
  });

  test('is not a scroll', async ({storm}) => {
    await storm.hold(storm.title('3'), {scroll: -120});
    await storm.expectSelected();
  });

  test('on a button is not one', async ({storm}) => {
    await storm.hold(storm.card('2').getByRole('button', {name: /^Pause/}));
    await storm.expectSelected();
  });

  test('that ends in a drag leaves the next key alone', async ({storm, page}) => {
    await storm.hold(storm.title('2'), {drag: -75});
    await storm.expectSelected('2');
    await storm.checkbox('4').focus();
    await page.keyboard.press('Space');
    await storm.expectSelected('2', '4');
  });

  // A tap elsewhere closes a panel anyway, but the end of a long press is no tap
  test('closes a panel that would remove another', async ({storm, deluge}) => {
    await storm.card('1').getByRole('button', {name: /^Remove/}).tap();
    await expect(storm.panel).toHaveCount(1);
    await storm.hold(storm.title('4'));
    await storm.expectSelected('4');
    await expect(storm.panel).toHaveCount(0);
    expect(deluge.calls).toEqual([]);
  });

  test('closes the menu, and what it asks about all', async ({storm, page}) => {
    await page.getByRole('button', {name: 'Menu'}).tap();
    await page.getByRole('button', {name: 'Remove all shown'}).tap();
    await expect(storm.panel).toHaveCount(2);
    await storm.hold(storm.title('4'));
    await storm.expectSelected('4');
    await expect(storm.panel).toHaveCount(0);
  });
});

test.describe('selecting', () => {
  test.beforeEach(async ({storm}) => {
    await storm.hold(storm.title('3'));
    await storm.card('4').tap(CORNER);
    await storm.card('2').tap(CORNER);
    await storm.expectSelected('2', '3', '4');
  });

  test('takes a tap anywhere on a card, and acts on none', async ({storm, page, deluge}) => {
    const controls = await storm.card('1').locator('.t-controls').boundingBox();
    await page.touchscreen.tap(controls.x + 10, controls.y + 10);
    await storm.expectSelected('1', '2', '3', '4');
    await storm.checkbox('1').tap();
    await storm.expectSelected('2', '3', '4');
    expect(deluge.calls).toEqual([]);
  });

  test('lasts through a poll, but for what is gone', async ({storm, deluge}) => {
    await storm.poll();
    await storm.expectSelected('2', '3', '4');
    await storm.bar.getByTitle('Remove').tap();
    await expect(storm.panel).toContainText('Remove 3');

    deluge.torrents = deluge.torrents.filter(t => t.Hash !== '3');
    await storm.expectSelected('2', '4');
    await expect(storm.panel).toContainText('Remove 2');
  });

  test('pauses only what is not paused, and ends', async ({storm, deluge}) => {
    await storm.bar.getByTitle('Pause').tap();
    await expect(storm.bar).toHaveCount(0);
    expect(deluge.calls).toEqual(['POST torrents/pause 2,3']);
  });

  test('leaves a tap just after it ends to nothing', async ({storm, page, deluge}) => {
    const pause = await storm.card('3').locator('.t-controls button').first().boundingBox();
    await storm.bar.getByTitle('Pause').tap();
    await expect(storm.bar).toHaveCount(0);
    await page.touchscreen.tap(pause.x + 22, pause.y + 22);
    await page.waitForTimeout(600);
    expect(deluge.calls).toEqual(['POST torrents/pause 2,3']);
    // And it does work once they're back
    await storm.card('3').getByRole('button', {name: /^Resume/}).tap();
    await expect.poll(() => deluge.calls.length).toBe(2);
  });

  test('is not ended by a late answer to an earlier one', async ({storm, deluge}) => {
    deluge.delay = 1000;
    await storm.bar.getByTitle('Pause').tap();
    await storm.bar.getByTitle('Cancel').tap();
    await storm.hold(storm.title('1'));
    await expect.poll(() => deluge.calls.length).toBe(1);
    await storm.poll();
    await storm.expectSelected('1');
  });

  test('removes what it says, and keeps what could not be', async ({storm, deluge}) => {
    deluge.failing.add('4');
    await storm.bar.getByTitle('Remove').tap();
    expect(deluge.calls).toEqual([]);
    await storm.panel.getByRole('button', {name: 'Remove 3', exact: true}).tap();
    await storm.expectSelected('4');
    expect(deluge.calls.sort()).toEqual(['DELETE torrent/2 false', 'DELETE torrent/3 false', 'DELETE torrent/4 false']);
  });

  test('labels them all', async ({storm, deluge}) => {
    await storm.bar.getByTitle('Label').tap();
    await storm.dialog.getByRole('button', {name: 'Use video'}).tap();
    await expect(storm.dialog).toHaveCount(0);
    await storm.expectSelected();
    expect(deluge.torrents.map(t => t.Label)).toEqual(['', 'video', 'video', 'video', '', '']);
  });

  test('labels the rest when one fails, and can try that again', async ({storm, deluge}) => {
    deluge.failing.add('2');
    await storm.bar.getByTitle('Label').tap();
    await storm.dialog.getByRole('button', {name: 'Clear their labels'}).tap();
    await expect(storm.dialog.getByRole('alert')).toContainText('1 of 3');
    expect([deluge.find('3').Label, deluge.find('4').Label]).toEqual(['', '']);

    deluge.failing.clear();
    await storm.dialog.getByRole('button', {name: 'Clear their labels'}).tap();
    await expect(storm.dialog).toHaveCount(0);
    expect(deluge.calls).toHaveLength(4);
  });
});

test('a search is still there once selecting ends', async ({storm, page}) => {
  const search = page.getByPlaceholder('Search or Torrent URL');
  await search.fill('iso');
  await expect(page.locator('t-torrent')).toHaveCount(2);
  await storm.hold(storm.title('3'));
  await storm.bar.getByTitle('Cancel').tap();
  await expect(search).toHaveValue('iso');
});

test('deleting a label applies nothing', async ({storm, deluge}) => {
  await storm.label('4').tap();
  await storm.dialog.getByRole('button', {name: 'Delete the label video'}).tap();
  await expect(storm.dialog.getByRole('button', {name: 'Use video'})).toHaveCount(0);
  expect(deluge.calls).toEqual(['DELETE labels/video']);
});

for (const width of [320, 360, 430]) {
  test(`all fits on one line at ${width} px, with large numbers`, async ({storm, page, deluge}) => {
    Object.assign(deluge.session, {NumPeers: 1021, DownloadRate: 1.2e8, UploadRate: 1.2e8});
    deluge.diskFree = 9.4e11;
    await page.setViewportSize({width, height: 700});
    await expect(page.locator('t-session-status')).toContainText('1021');
    await storm.expectFits();
    expect((await page.locator('t-session-status').boundingBox()).height).toBeLessThan(40);

    await storm.hold(storm.title('1'));
    await storm.expectSelected('1');
    await storm.expectFits();
  });
}
