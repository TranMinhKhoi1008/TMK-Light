/**
 * Zero-rerender pointer focus registry for keyboard arrow nudging.
 * When the mouse hovers a slider in the right Inspector panel, ArrowUp/ArrowDown
 * nudges that slider gently without triggering React re-renders on hover.
 */
export interface ActiveSliderController {
  label: string;
  nudge: (direction: 1 | -1, coarse: boolean) => void;
}

let hoveringInspector = false;
let activeSlider: ActiveSliderController | null = null;

export function setHoveringInspector(value: boolean) {
  hoveringInspector = value;
  if (!value) {
    activeSlider = null;
  }
}

export function isHoveringInspector(): boolean {
  return hoveringInspector;
}

export function setActiveSlider(ctrl: ActiveSliderController | null) {
  activeSlider = ctrl;
}

export function getActiveSlider(): ActiveSliderController | null {
  return hoveringInspector ? activeSlider : null;
}
