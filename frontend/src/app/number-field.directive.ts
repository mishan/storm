import {Directive, ElementRef, HostListener} from '@angular/core';

/**
 * Holds a number field to its step and least, which a browser does only in a form that it sends.
 * Storm refuses a whole request for one decimal where Deluge wants a whole number
 */
@Directive({
  selector: 'input[type=number]'
})
export class NumberFieldDirective {
  constructor(private host: ElementRef<HTMLInputElement>) {
  }

  @HostListener('change')
  onChange(): void {
    const field = this.host.nativeElement;
    if (field.value === '') {
      return;
    }

    let value = field.step === 'any' ? +field.value : Math.round(+field.value);
    if (value < parseFloat(field.min)) {
      value = parseFloat(field.min);
    }

    if (value !== +field.value) {
      field.value = `${value}`;
      field.dispatchEvent(new Event('input'));
    }
  }

  // Or scrolling past a field that has the focus would change it
  @HostListener('wheel')
  onWheel(): void {
    this.host.nativeElement.blur();
  }
}
