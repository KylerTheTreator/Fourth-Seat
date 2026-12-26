/** Throws from contract stubs so an unimplemented call is obvious. Remove call sites as teams implement them. */
export function notImplemented(team: string, what: string): never {
  throw new Error(`TODO(${team}): ${what} is not implemented yet`);
}
