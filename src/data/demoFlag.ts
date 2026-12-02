/**
 * Demo mode, shared by the page and the server: while it is on, every role may fill in, lock and reopen every module
 * and enroll and discontinue participants. On the server, everything entered goes to a separate demo database (see
 * server/demo.ts) that is emptied when demo mode is turned off, so real study records are never touched.
 */
let on = false;

export function isDemoOpen(): boolean {
  return on;
}

export function setDemoOpen(v: boolean): void {
  on = v;
}
