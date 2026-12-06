/**
 * Where to go after logging in. The value comes from the address bar, so only a
 * path inside this app is accepted: never another site, a "//host" or a
 * "\host" (some browsers treat a backslash as a slash). The fragment is cut off.
 */
export function safeReturnUrl(value: unknown): string {
  if (typeof value !== 'string') return '/';
  const path = value.split('#')[0];
  const plain = /^\/(?![/\\])[^\\\u0000-\u001f\u007f]*$/.test(path);
  return plain ? path : '/';
}
