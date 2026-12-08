/** A profile's address ends in its public ID. Nothing else under /open-talent does. */
export const PUBLIC_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One profile's own page: /open-talent/<id>, without a query. */
export function isProfilePath(path: string): boolean {
  const [empty, section, id, ...rest] = path.split('/');
  return empty === '' && section === 'open-talent' && !rest.length && PUBLIC_ID.test(id ?? '');
}
