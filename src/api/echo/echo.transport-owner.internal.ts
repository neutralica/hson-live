/** Private release hook for a transport whose sole Echo owner has ended. */
const owners = new WeakMap<object, Readonly<{ release: () => void; suspend?: () => void }>>();

export function register_echo_transport_owner_release_internal(transport: object, release: () => void, suspend?: () => void): void {
  owners.set(transport, { release, ...(suspend === undefined ? {} : { suspend }) });
}

export function release_echo_transport_owner_internal(transport: object): void {
  const owner = owners.get(transport);
  owners.delete(transport);
  owner?.release();
}

export function suspend_echo_transport_internal(transport: object): void {
  owners.get(transport)?.suspend?.();
}
