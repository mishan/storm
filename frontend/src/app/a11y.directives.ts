import {AfterViewInit, Directive, ElementRef, Input, OnDestroy} from '@angular/core';
import {OverlayPanel} from 'primeng/overlaypanel';
import {Subscription} from 'rxjs';

// What this version of PrimeNG leaves out for the keyboard and for screen readers

// Only when nothing else has taken it
const giveFocusBack = (to: Element, from: Element): void => {
  if ((document.activeElement === document.body || from?.contains(document.activeElement)) && to instanceof HTMLElement) {
    to.focus({preventScroll: true});
  }
};

/**
 * Names the controls and progress bars within a PrimeNG component that takes no name itself
 */
@Directive({
  selector: '[tName]'
})
export class NameDirective implements AfterViewInit {
  @Input('tName') name: string;

  constructor(private host: ElementRef<HTMLElement>) {
  }

  ngAfterViewInit(): void {
    this.host.nativeElement.querySelectorAll('input, [role=button], [role=progressbar]')
      .forEach(e => e.setAttribute('aria-label', this.name));
  }
}

/**
 * Names the dialog that this is in, and gives the focus back once it closes
 */
@Directive({
  selector: '[tDialogName]'
})
export class DialogNameDirective implements AfterViewInit, OnDestroy {
  @Input('tDialogName') name: string;

  private opener = document.activeElement;
  private dialog: Element;

  constructor(private host: ElementRef<HTMLElement>) {
  }

  ngAfterViewInit(): void {
    // Once the dialog has put this inside itself
    setTimeout(() => {
      this.dialog = this.host.nativeElement.closest('[role=dialog]');
      this.dialog?.setAttribute('aria-label', this.name);
      this.dialog?.setAttribute('aria-modal', 'true');
      this.dialog?.querySelector('.p-dialog-header-icon')?.setAttribute('aria-label', 'Close');
    });
  }

  ngOnDestroy(): void {
    setTimeout(() => giveFocusBack(this.opener, this.dialog));
  }
}

/**
 * Moves the focus into a panel as it opens and back as it closes, names it after the button that opens it, and
 * closes it with Escape. The panel gets the focus and not its first button, which a second Enter would press
 */
@Directive({
  selector: 'p-overlayPanel'
})
export class PanelFocusDirective implements OnDestroy {
  private opener: HTMLElement;
  private container: HTMLElement;
  private shown: Subscription;
  private hidden: Subscription;

  constructor(panel: OverlayPanel) {
    this.shown = panel.onShow.subscribe(() => {
      this.opener = panel.target.closest('button');
      const container = this.container = panel.container;
      container.tabIndex = -1;
      container.setAttribute('role', 'dialog');
      container.setAttribute('aria-label', this.opener?.getAttribute('aria-label') || this.opener?.title || '');
      container.addEventListener('keydown', event => {
        // A dropdown that's open in it goes first. Seen here before the dropdown closes, as this captures
        if (event.key === 'Escape' && (event.target as Element).getAttribute('aria-expanded') !== 'true') {
          panel.hide();
        }
      }, true);
      // It's moved to the end of the page next, which would take the focus from it
      setTimeout(() => container.focus({preventScroll: true}));
    });
    this.hidden = panel.onHide.subscribe(() => giveFocusBack(this.opener, this.container));
  }

  ngOnDestroy(): void {
    this.shown.unsubscribe();
    this.hidden.unsubscribe();
  }
}
