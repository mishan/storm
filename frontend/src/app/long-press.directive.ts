import {Directive, ElementRef, EventEmitter, HostListener, OnDestroy, Output} from '@angular/core';

const HOLD_MS = 450;
const MOVE_PX = 10;

/**
 * Emits the element under a finger or pen that is held still
 */
@Directive({
  selector: '[tLongPress]'
})
export class LongPressDirective implements OnDestroy {
  @Output('tLongPress') longPress = new EventEmitter<Element>();

  private timer: number;
  private start: PointerEvent = null;
  private swallowClick = false;

  constructor(private host: ElementRef<HTMLElement>) {
    // Letting go of a long press is a click too, which must not reach what was pressed
    host.nativeElement.addEventListener('click', this.onClick, true);
  }

  ngOnDestroy(): void {
    this.end();
    this.host.nativeElement.removeEventListener('click', this.onClick, true);
  }

  @HostListener('pointerdown', ['$event'])
  onDown(event: PointerEvent): void {
    this.end();
    this.swallowClick = false;
    const target = event.target as Element;
    if (event.pointerType === 'mouse' || !event.isPrimary || target.closest('.p-button, input')) {
      return;
    }

    this.start = event;
    this.timer = window.setTimeout(() => {
      this.swallowClick = true;
      this.longPress.emit(target);
    }, HOLD_MS);

    // On the document, as an element that is moved during a touch hears no more of it
    document.addEventListener('pointermove', this.onMove);
    document.addEventListener('pointerup', this.end);
    document.addEventListener('pointercancel', this.onCancel);
  }

  // Otherwise the phone opens its own menu over the press
  @HostListener('contextmenu', ['$event'])
  onContextMenu(event: Event): void {
    if (this.start) {
      event.preventDefault();
    }
  }

  private onMove = (event: PointerEvent): void => {
    if (Math.hypot(event.x - this.start.x, event.y - this.start.y) > MOVE_PX) {
      this.onCancel();
    }
  }

  // No click will come
  private onCancel = (): void => {
    this.swallowClick = false;
    this.end();
  }

  private end = (): void => {
    window.clearTimeout(this.timer);
    this.start = null;
    document.removeEventListener('pointermove', this.onMove);
    document.removeEventListener('pointerup', this.end);
    document.removeEventListener('pointercancel', this.onCancel);
  }

  private onClick = (event: Event): void => {
    if (this.swallowClick) {
      this.swallowClick = false;
      event.stopPropagation();
      event.preventDefault();
    }
  }
}
