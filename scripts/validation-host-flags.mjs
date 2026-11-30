// Private graphical validation profiles use test credentials and local fixtures.
export const chromeIsolationArgs = Object.freeze([
  "--use-mock-keychain",
  "--disable-updater-scheduler",
  "--disable-background-networking",
  "--disable-component-update",
]);

export const vscodeCliIsolationArgs = Object.freeze(["--use-inmemory-secretstorage"]);

export const vscodeIsolationArgs = Object.freeze([
  "--use-mock-keychain",
  ...vscodeCliIsolationArgs,
]);
