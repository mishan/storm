import {Component, Input, ViewChild} from '@angular/core';
import {BreakpointObserver, Breakpoints} from '@angular/cdk/layout';
import {Observable} from 'rxjs';
import {map} from 'rxjs/operators';
import {OverlayPanel} from 'primeng/overlaypanel';

@Component({
  selector: 't-breakpoint-overlay',
  templateUrl: './breakpoint-overlay.component.html',
  styleUrls: ['./breakpoint-overlay.component.scss']
})
export class BreakpointOverlayComponent {
  @Input('icon') icon: string;
  @Input() label: string;
  @Input('styleClass') styleClass: string;
  @Input('contentActivated') contentActivated = false;

  @Input() set closed(closed: boolean) {
    if (closed) {
      this.panel?.hide();
    }
  }

  @ViewChild('panel') panel: OverlayPanel;

  $breakpoint: Observable<boolean>;

  constructor(breakpointObserver: BreakpointObserver) {
    // Breakpoint observable to switch the view to small handset view
    this.$breakpoint = breakpointObserver.observe(
      [Breakpoints.Small, Breakpoints.HandsetPortrait]
    ).pipe(
      map(state => state.matches)
    );
  }

}
