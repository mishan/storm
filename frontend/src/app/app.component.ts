import {Component} from '@angular/core';
import {BehaviorSubject, combineLatest, EMPTY, forkJoin, Observable, of, timer} from 'rxjs';
import {catchError, delay, filter, mergeMap, retryWhen, switchMap, tap} from 'rxjs/operators';
import {ApiException, ApiService, DiskSpace, Hash, SessionStatus, State, Torrent, ViewTorrent} from './api.service';
import {SelectItem} from 'primeng/api';
import {FocusService} from './focus.service';
import {DialogService} from 'primeng/dynamicdialog';
import {PluginEnableComponent} from './components/plugin-enable/plugin-enable.component';
import {TorrentSearchPipe} from './torrent-search.pipe';
import {TorrentEditLabelService} from './components/torrent-edit-label-dialog/torrent-edit-label-dialog.component';

type OptionalState = State | null;


@Component({
  selector: 't-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
})
export class AppComponent {
  sortByField: keyof Torrent = null;
  sortReverse = false;

  sortOptions: SelectItem<keyof Torrent>[] = [
    {
      label: 'Sort by',
      value: null
    },
    {
      label: 'State',
      value: 'State'
    },
    {
      label: 'Added',
      value: 'TimeAdded'
    },
    {
      label: 'Progress',
      value: 'Progress'
    },
    {
      label: 'ETA',
      value: 'ETA'
    },
    {
      label: 'Name',
      value: 'Name'
    },
    {
      label: 'Size',
      value: 'TotalSize'
    },
    {
      label: 'Ratio',
      value: 'Ratio'
    },
    {
      label: 'Seeding',
      value: 'SeedingTime'
    }
  ];

  filterStatesOptions: SelectItem<OptionalState>[] = [
    {
      label: 'All states',
      value: null,
    },
    {
      label: 'Active',
      value: 'Active'
    },
    {
      label: 'Queued',
      value: 'Queued',
    },
    {
      label: 'Downloading',
      value: 'Downloading',
    },
    {
      label: 'Seeding',
      value: 'Seeding',
    },
    {
      label: 'Paused',
      value: 'Paused'
    },
    {
      label: 'Error',
      value: 'Error'
    }
  ];

  searchText: string;

  // All torrent hashes within the current view
  hashesInView: string[];
  // Current view is empty
  empty = false;
  stateInView: OptionalState;
  sessionStatus: SessionStatus = {
    HasIncomingConnections: false,
    UploadRate: 0,
    DownloadRate: 0,
    PayloadUploadRate: 0,
    PayloadDownloadRate: 0,
    TotalDownload: 0,
    TotalUpload: 0,
    NumPeers: 0,
    DhtNodes: 0,
  };
  diskSpace: DiskSpace;

  torrents: ViewTorrent[];
  // Torrents matching the current search
  torrentsInView: ViewTorrent[];
  selected: ViewTorrent[] = [];
  hashesSelected: string[] = [];

  connected = true;
  // Refused by a sign-in proxy in front of Storm
  signedOut = false;
  lastEtag: string;

  get$: BehaviorSubject<OptionalState>;

  constructor(private api: ApiService, private focus: FocusService, private dialogService: DialogService,
              private editLabelService: TorrentEditLabelService) {
    this.get$ = new BehaviorSubject<OptionalState>(null);
    this.refreshInterval(2000);
  }


  /**
   * Opens the PluginEnable dialog component
   * @private
   */
  private enableLabelPlugin(): Observable<void> {
    const ref = this.dialogService.open(PluginEnableComponent, {
      header: 'Enable Plugin',
      showHeader: false,
      closable: false,
      closeOnEscape: false,
      dismissableMask: false,
      styleClass: 't-dialog-responsive',
      data: {
        name: 'Label'
      }
    });

    return ref.onClose;
  }

  /**
   * Updates the list of torrents at every given interval,
   * or when the selected $get state is updated.
   * @param interval
   * Update interval in milliseconds
   */
  private refreshInterval(interval: number): void {
    const timer$ = timer(0, interval);

    // Ensure the label plugin is enabled
    const labelPluginEnabled$ = this.api.plugins().pipe(
      retryWhen(errors => errors.pipe(
        tap(err => this.onDisconnected(err)),
        delay(interval)
      )),
      switchMap(plugins => {
        this.connected = true;
        this.signedOut = false;
        const ok = plugins.findIndex(name => name === 'Label') > -1;
        if (ok) {
          return of(true);
        }

        return this.enableLabelPlugin();
      })
    );

    const interval$ = combineLatest([timer$, this.focus.observe, this.get$, labelPluginEnabled$]);

    interval$.pipe(
      // Continue only when in focus
      filter(([_, focus]) => focus),

      // Switch to API response of torrents
      mergeMap(([_, focus, state]) => this.api.viewUpdate(this.lastEtag, state).pipe(
        catchError(err => {
          console.error('Connection error', err);
          this.onDisconnected(err);
          this.lastEtag = null;
          return EMPTY;
        }),
      )),
    ).subscribe(
      response => {
        this.connected = true;
        this.signedOut = false;
        this.sessionStatus = response.Session;
        this.diskSpace = {FreeBytes: response.DiskFree};
        this.torrents = response.Torrents;
        this.lastEtag = response.ETag;
        this.updateView();
      }
    );
  }

  private updateView(): void {
    if (!this.torrents) {
      return;
    }

    this.torrentsInView = new TorrentSearchPipe().transform(this.torrents, this.searchText);
    this.empty = this.torrentsInView.length === 0;
    this.hashesInView = this.torrentsInView.map(t => t.Hash);

    const statesInView = new Set(this.torrentsInView.map(t => t.State));
    const [onlyStateInView] = statesInView.size === 1 ? statesInView : [];
    this.stateInView = onlyStateInView || null;
    this.select(this.hashesSelected);
  }

  /**
   * Selects these torrents and no others.
   * Any that are not in view are left out, so that nothing unseen is acted on
   */
  select(hashes: string[]): void {
    const [last] = this.hashesSelected;
    this.selected = this.torrentsInView.filter(t => hashes.includes(t.Hash));
    this.hashesSelected = this.selected.map(t => t.Hash);

    // The bar goes, and the keyboard's place with it
    if (!this.selected.length && document.activeElement?.closest('.t-select-bar')) {
      document.querySelector<HTMLElement>(`[data-hash="${last}"] .t-select`)?.focus({preventScroll: true});
    }
  }

  onToggleSelected(hash: string): void {
    this.select(this.hashesSelected.includes(hash)
      ? this.hashesSelected.filter(h => h !== hash)
      : [...this.hashesSelected, hash]);
  }

  onLongPress(target: Element): void {
    const hash = target.closest('[data-hash]')?.getAttribute('data-hash');
    if (hash) {
      this.onToggleSelected(hash);
    }
  }

  private deselect(hashes: string[]): void {
    this.select(this.hashesSelected.filter(h => !hashes.includes(h)));
  }

  anySelected(state: State, is = true): boolean {
    return this.selected.some(t => (t.State === state) === is);
  }

  onLabelSelected(): void {
    const labels = new Set(this.selected.map(t => t.Label));
    const [sharedLabel] = labels.size === 1 ? labels : [];

    const hashes = this.hashesSelected;
    this.editLabelService.open(hashes, sharedLabel).subscribe(label => {
      if (label !== sharedLabel) {
        this.deselect(hashes);
      }
    });
  }

  onSearch(text: string): void {
    this.searchText = text;
    this.updateView();
  }

  private onDisconnected(err: ApiException): void {
    this.connected = false;
    this.signedOut = err.status === 403;
  }

  public trackBy(index: number, torrent: Hash): string {
    return torrent.Hash;
  }


  onToggleInView(targetState: 'pause' | 'resume', torrents: ViewTorrent[]): void {
    if (!torrents || torrents.length === 0) {
      return;
    }

    const fromSelection = torrents === this.selected;
    let res: Observable<void>;
    switch (targetState) {
      case 'pause':
        res = this.api.pause(...torrents.filter(t => t.State !== 'Paused').map(t => t.Hash));
        break;
      case 'resume':
        res = this.api.resume(...torrents.filter(t => t.State === 'Paused').map(t => t.Hash));
        break;
    }

    res.subscribe(
      // Not the whole selection, which may be a new one by now
      _ => fromSelection && this.deselect(torrents.map(t => t.Hash))
    );
  }
}
