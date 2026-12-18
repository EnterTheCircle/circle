/** Phone + id checks so Known / Circle adds stay one-way and unique. */

/** Known is capped so the orbit stays smooth on device. */
export const MAX_KNOWN = 200;

export function phoneKey10(raw?: string | null): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length > 10) d = d.slice(-10);
  return d.length >= 10 ? d : '';
}

type HeldPerson = { id: string; pendingPhone?: string };

export type HeldLayer = 'circle' | 'known';

export function heldLayerFor(opts: {
  personId?: string | null;
  phones?: Array<string | null | undefined>;
  knownPeople: HeldPerson[];
  circlePeople: HeldPerson[];
}): HeldLayer | null {
  const id = String(opts.personId || '').trim();
  const keys = new Set((opts.phones || []).map(phoneKey10).filter(Boolean));
  const hits = (list: HeldPerson[]) =>
    list.some((p) => {
      if (id && p.id === id) return true;
      const pk = phoneKey10(p.pendingPhone);
      return !!pk && keys.has(pk);
    });
  if (hits(opts.circlePeople)) return 'circle';
  if (hits(opts.knownPeople)) return 'known';
  return null;
}
