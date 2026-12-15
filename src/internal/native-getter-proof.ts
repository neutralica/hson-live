const function_source = Function.prototype.toString;

/** Recognize named native accessors on a qualified browser interface. */
export function is_named_native_getter(member: string, getter: (() => unknown) | undefined): getter is () => unknown {
  if (getter === undefined) return false;
  const pattern = /^function\s+(?:get\s+)?(\w+)\s*\(\)\s*\{\s*\[native code\]\s*\}$/u;
  return pattern.exec(Reflect.apply(function_source, getter, []))?.[1] === member;
}
