import {test as base, expect, Locator, Page, Route} from '@playwright/test';
import {existsSync, readFileSync} from 'fs';
import {extname, join} from 'path';

const DIST = join(__dirname, '../dist');
const TYPES: {[extension: string]: string} = {'.js': 'text/javascript', '.css': 'text/css'};

const torrent = (Hash: string, Name: string, State: string, Progress: number, TotalSize: number, more = {}) => ({
  Hash, Name, State, Progress, TotalSize, Label: '', DownloadLocation: '/data', TrackerHost: '', ETA: 0, Ratio: 0,
  SeedingTime: 0, DownloadPayloadRate: 0, UploadPayloadRate: 0, ...more
});

/** Answers as Storm does, for a Deluge that isn't there */
export class FakeDeluge {
  torrents = [
    torrent('1', 'debian-testing-amd64-DVD-1 Installer With Firmware And Every Desktop', 'Seeding', 100, 23e9, {SeedingTime: 1e7}),
    torrent('2', 'Big.Buck.Bunny.Sunflower.Edition.2160p.60fps.Stereo', 'Downloading', 2.8, 15e9, {ETA: 1380, DownloadPayloadRate: 1e7}),
    torrent('3', 'ubuntu-desktop-amd64.iso', 'Seeding', 100, 6e9, {Label: 'linux', Ratio: 2.59}),
    torrent('4', 'archlinux-x86_64.iso', 'Paused', 61.37, 1e9, {Label: 'linux'}),
    torrent('5', 'Sintel 4K Remaster', 'Queued', 0, 13e9),
    torrent('6', 'raspios-arm64-lite.img.xz', 'Error', 100, 5e8),
  ];
  labels = ['linux', 'video'];
  session = {NumPeers: 21, DhtNodes: 373, DownloadRate: 1e7, UploadRate: 16e3, TotalDownload: 4e8, TotalUpload: 6e7};
  diskFree = 1.8e11;

  /** Every request that changes something, as "METHOD path ids body" */
  calls: string[] = [];
  /** Torrents that can't be removed or labeled */
  failing = new Set<string>();
  /** How long a change takes to answer, in ms */
  delay = 0;

  find(hash: string) {
    return this.torrents.find(t => t.Hash === hash);
  }

  async answer(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/', '');
    const ids = url.searchParams.getAll('id');
    const body = request.postDataJSON();
    const json = (value: unknown, status = 200) => route.fulfill({json: value, status});

    if (request.method() !== 'GET') {
      await new Promise(done => setTimeout(done, this.delay));
      this.calls.push([request.method(), path, ids.join() || url.searchParams.get('files'), body && JSON.stringify(body)]
        .filter(Boolean).join(' '));
    }

    if (path === 'plugins') {
      return json(['Label']);
    }
    if (path === 'labels') {
      return json(this.labels);
    }
    if (path.startsWith('view')) {
      const state = url.searchParams.get('state');
      return json({
        Torrents: this.torrents.filter(t => !state || t.State === state),
        Session: this.session, DiskFree: this.diskFree, ETag: `${Math.random()}`,
      });
    }
    if (path === 'torrents/pause' || path === 'torrents/resume') {
      ids.forEach(id => this.find(id).State = path.endsWith('pause') ? 'Paused' : 'Seeding');
      return json(null);
    }
    if (path === 'torrents') {
      return json({ID: 'new'});
    }

    const [kind, name, part] = path.split('/');
    if (kind === 'labels') {
      this.labels = request.method() === 'POST' ? [...this.labels, name] : this.labels.filter(l => l !== name);
      return json(null);
    }
    if (request.method() === 'GET') {
      return json(this.find(name));
    }
    if (this.failing.has(name)) {
      return json({Error: 'refused'}, 500);
    }
    if (part === 'label') {
      this.find(name).Label = body.Label;
    } else {
      this.torrents = this.torrents.filter(t => t.Hash !== name);
    }
    return json(null);
  }
}

/** The page, and what a person does to it */
export class Storm {
  bar: Locator;
  panel: Locator;
  dialog: Locator;

  constructor(readonly page: Page) {
    this.bar = page.getByRole('toolbar', {name: 'Selected torrents'});
    this.panel = page.locator('.p-overlaypanel');
    this.dialog = page.locator('.p-dialog');
  }

  card(hash: string): Locator {
    return this.page.locator(`t-torrent[data-hash="${hash}"]`);
  }

  title(hash: string): Locator {
    return this.card(hash).getByRole('heading');
  }

  checkbox(hash: string): Locator {
    return this.card(hash).getByRole('checkbox');
  }

  label(hash: string): Locator {
    return this.card(hash).getByTitle('Edit label');
  }

  async expectSelected(...hashes: string[]): Promise<void> {
    await expect.poll(() => this.page.locator('t-torrent:has(.t-selected)')
      .evaluateAll(cards => cards.map(c => c.getAttribute('data-hash')))).toEqual(hashes);
  }

  async expectFits(): Promise<void> {
    // Not innerWidth, which grows with what doesn't fit
    expect(await this.page.evaluate(() => document.documentElement.scrollWidth)).toBe(this.page.viewportSize().width);
  }

  /** The list as the page shows it once it has asked again */
  async poll(): Promise<void> {
    await this.page.waitForResponse(/api\/view/);
    await this.page.waitForResponse(/api\/view/);
  }

  /** A finger held on something, that first scrolls or is dragged away at the end */
  async hold(on: Locator, {scroll = 0, drag = 0} = {}): Promise<void> {
    const box = await on.boundingBox();
    const [x, y] = [box.x + Math.min(40, box.width / 2), box.y + box.height / 2];
    const cdp = await this.page.context().newCDPSession(this.page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at: number) => cdp.send('Input.dispatchTouchEvent',
      {type, touchPoints: type === 'touchEnd' ? [] : [{x, y: at}]});

    await touch('touchStart', y);
    const move = async (by: number) => {
      for (let step = 1; by && step <= 5; step++) {
        await touch('touchMove', y + by * step / 5);
      }
    };
    await move(scroll);
    await this.page.waitForTimeout(600);
    await move(drag);
    await touch('touchEnd', y);
  }
}

export const test = base.extend<{deluge: FakeDeluge, storm: Storm}>({
  deluge: async ({}, use) => use(new FakeDeluge()),
  storm: async ({page, deluge}, use) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => m.type() === 'error' && !/Failed to (load|remove)/.test(m.text()) && errors.push(m.text()));

    await page.route('**/*', route => {
      const {pathname} = new URL(route.request().url());
      if (pathname.startsWith('/api/')) {
        return deluge.answer(route);
      }
      if (pathname === '/') {
        return route.fulfill({
          contentType: 'text/html',
          body: readFileSync(join(DIST, 'index.html'), 'utf8')
            .replace('{{ .BasePath }}', '/').replace('{{ .BaseAPIPath }}', '/api/'),
        });
      }
      const file = join(DIST, pathname);
      return existsSync(file)
        ? route.fulfill({body: readFileSync(file), contentType: TYPES[extname(file)] ?? 'application/octet-stream'})
        : route.fulfill({status: 404});
    });
    await page.goto('http://storm.test/');
    await page.locator('t-torrent').first().waitFor();

    await use(new Storm(page));
    expect(errors, 'errors in the page').toEqual([]);
  },
});

export {expect};
