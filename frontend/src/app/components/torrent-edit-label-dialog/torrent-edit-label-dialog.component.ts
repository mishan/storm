import {Component, Injectable} from '@angular/core';
import {DialogService, DynamicDialogConfig, DynamicDialogRef} from "primeng/dynamicdialog";
import {ApiService} from "../../api.service";
import {BehaviorSubject, combineLatest, EMPTY, from, Observable, of} from "rxjs";
import {catchError, concatMap, delay, filter, finalize, map, mapTo, shareReplay, switchMap, toArray} from "rxjs/operators";

interface LabelSuggestion {
  value: string;
  new: boolean;
  clear: boolean;
}

@Component({
  selector: 't-torrent-edit-label-dialog',
  templateUrl: './torrent-edit-label-dialog.component.html',
  styleUrls: ['./torrent-edit-label-dialog.component.scss']
})
export class TorrentEditLabelDialogComponent {
  ids: string[];
  // How many could not be labeled, of how many
  failed: [number, number];
  saving = false;
  label: string;
  initialLabel: string;

  query$ = new BehaviorSubject<string>('');
  refresh$ = new BehaviorSubject<void>(null);
  labels$: Observable<string[]>;
  suggestions$: Observable<LabelSuggestion[]>;

  constructor(private ref: DynamicDialogRef, config: DynamicDialogConfig, private api: ApiService) {
    this.ids = config.data.ids;
    this.label = '';
    this.initialLabel = config.data.currentLabel ? config.data.currentLabel : '';

    this.labels$ = this.refresh$.pipe(
      switchMap(_ => this.api.labels().pipe(catchError(() => EMPTY))),
      shareReplay(1)
    );

    this.suggestions$ = combineLatest([this.labels$, this.query$]).pipe(
      map(([labels, query]) => {
        const suggestions: LabelSuggestion[] = [];
        const preparedQuery = query.toLocaleLowerCase();

        let hasExactMatch = false;
        for (const label of labels) {

          // Don't suggest the initial label
          if (!!this.initialLabel && preparedQuery === this.initialLabel) {
            hasExactMatch = true;
            continue
          }

          // Suggest an existing label if it partially matches
          if (!preparedQuery || label.includes(preparedQuery)) {
            // Only suggest this label if there was no initial label, or if this label does not match the initial
            if (this.initialLabel === '' || label !== this.initialLabel) {
              suggestions.push({value: label, new: false, clear: false})
            }
          }

          if (label === preparedQuery) {
            hasExactMatch = true
          }
        }

        // If there is a query to suggest, and there's no exact match then suggest creating a new label
        if (preparedQuery && !hasExactMatch) {
          suggestions.push({value: preparedQuery, new: true, clear: false})
        }

        // If there was an initial label, or several torrents may have different ones, then suggest clearing it
        if (!!this.initialLabel || this.ids.length > 1) {
          suggestions.push({value: '', new: false, clear: true})
        }

        return suggestions
      })
    )
  }

  onDeleteLabel($event: Event, name: string): void {
    // The button that applies the label is around this one
    $event.stopPropagation();

    this.api.deleteLabel(name).subscribe(
      _ => {
        if (name === this.label) {
          this.label = '';
        }

        this.refresh$.next(null)
      }
    )
  }

  onComplete($event: { query: string }) {
    this.query$.next($event.query)
  }

  onApplySuggestion(suggestion: LabelSuggestion): void {
    // Do nothing if the label is unchanged
    if (suggestion.value === this.initialLabel && !suggestion.new && !suggestion.clear) {
      this.ref.close();
      return;
    }

    this.saving = true;
    let prep$: Observable<void> = of(null)

    // If the label is not empty then check it is not one of the existing labels
    if (suggestion.value && suggestion.new) {
      prep$ = this.api.createLabel(suggestion.value).pipe(
        // Deluge has issues when a torrent label is set immediately after setting it
        delay(200)
      )
    }

    prep$.pipe(
      switchMap(_ => from(this.ids)),
      concatMap(id => this.api.setTorrentLabel(id, {Label: suggestion.value}).pipe(
        mapTo(null),
        // One that fails must not stop the others
        catchError(() => of(id))
      )),
      filter(failedId => failedId !== null),
      toArray(),
      finalize(() => {
        this.saving = false;
        this.refresh$.next(null);
      })
    ).subscribe(
      failed => {
        if (!failed.length) {
          this.ref.close(suggestion.value);
          return;
        }

        this.failed = [failed.length, this.ids.length];
        this.ids = failed;
      }
    )
  }
}

@Injectable({
  providedIn: 'root',
})
export class TorrentEditLabelService {
  constructor(private dialogService: DialogService) {
  }

  public open(ids: string[], currentLabel?: string): Observable<string> {
    const ref = this.dialogService.open(TorrentEditLabelDialogComponent, {
      header: ids.length > 1 ? `Label ${ids.length} torrents` : 'Edit Label',
      showHeader: true,
      closable: true,
      closeOnEscape: true,
      dismissableMask: true,
      styleClass: 't-dialog-responsive',
      data: {
        ids,
        currentLabel,
      }
    });

    return ref.onClose.pipe(
      map(value => typeof value === 'undefined' ? currentLabel : value)
    )
  }
}
