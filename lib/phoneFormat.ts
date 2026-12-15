/** Digits only (US-friendly; strips leading 1 if 11 digits). */
export function phoneDigits(raw: string) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d.slice(0, 10);
}

/** Display mask: (555) 000-0000 */
export function formatPhoneMask(raw: string) {
  const d = phoneDigits(raw);
  if (d.length === 0) return '';
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Normalize for storage / auth compare. */
export function normalizePhone(raw: string) {
  const d = phoneDigits(raw);
  return d.length === 10 ? d : String(raw || '').replace(/\D/g, '');
}
