import { useSyncExternalStore } from 'react';
import { PREVIEW_MODE } from '../data/previewMode';
import { setDemoOpen } from '../data/demoFlag';

/*
 * Demo mode, switched on from System control: every module is open to every role, Previous / Next steps through all
 * ten, and everything entered goes to a separate demo sandbox that is wiped when demo mode is turned off (see
 * server/demo.ts). The site banner fetches the switch and calls setDemoMode; the page reloads when it changes.
 */
let demoOn = false;
const listeners = new Set<() => void>();

export function setDemoMode(on: boolean) {
  if (demoOn === on) return;
  demoOn = on;
  setDemoOpen(on);
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** True in demo mode, or in a build with preview mode on. */
export function usePreviewMode(): boolean {
  const demo = useSyncExternalStore(subscribe, () => demoOn, () => false);
  return PREVIEW_MODE || demo;
}
