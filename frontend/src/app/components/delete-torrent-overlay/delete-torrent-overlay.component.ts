import {Component, EventEmitter, Input, Output, ViewChild} from '@angular/core';
import {ApiService} from '../../api.service';
import {OverlayPanel} from 'primeng/overlaypanel';
import {catchError, finalize, mergeMap} from 'rxjs/operators';
import {EMPTY, from} from 'rxjs';

@Component({
  selector: 't-delete-torrent-overlay',
  templateUrl: './delete-torrent-overlay.component.html',
  styleUrls: ['./delete-torrent-overlay.component.scss']
})
export class DeleteTorrentOverlayComponent {
  @Input('torrents') torrents: string[];
  // Selecting torrents closes what was asked about others
  @Input() set closed(closed: boolean) {
    if (closed) {
      this.overlay?.hide();
    }
  }

  @Output('removed') removed = new EventEmitter<boolean>();


  @ViewChild('overlay') overlay: OverlayPanel;


  processing = false;

  constructor(private api: ApiService) {
  }

  public toggle($event): void {
    this.processing = false;
    this.overlay.toggle($event, $event.target);
  }

  onRemove(withData: boolean): void {
    if (this.processing) {
      return;
    }
    this.processing = true;

    from(this.torrents).pipe(
      mergeMap(hash => this.api.removeTorrent(withData, hash).pipe(
        // One that fails must not cancel the others
        catchError(err => {
          console.error('Failed to remove torrent', err);
          return EMPTY;
        })
      )),
      finalize(() => {
        // Still processing, as the panel can be pressed while it fades
        this.overlay.hide();
        this.removed.emit(true);
      })
    ).subscribe(
      _ => console.log('torrent deleted'),
    );
  }
}
