import { Platform } from 'react-native';
import type { Person } from '@/constants/mockData';
import { defaultAvatar, initialsFromName } from '@/constants/mockData';

export type DeviceContact = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  emails: string[];
  phones: string[];
};

export type ContactsPermission = 'granted' | 'denied' | 'undetermined';

export type ContactsAccessPrivileges = 'all' | 'limited' | 'none' | 'unknown';

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] || full || 'Friend', lastName: parts.slice(1).join(' ') };
}

type ContactsPermissionResponse = {
  status?: string;
  granted?: boolean;
  canAskAgain?: boolean;
  accessPrivileges?: 'all' | 'limited' | 'none';
};

/** iOS 18+ limited access still counts as allowed. */
export function isContactsPermissionAllowed(perm: ContactsPermissionResponse | null | undefined) {
  if (!perm) return false;
  if (perm.granted === true) return true;
  if (perm.status === 'granted') return true;
  if (perm.accessPrivileges === 'all' || perm.accessPrivileges === 'limited') return true;
  return false;
}

function mapPermission(perm: ContactsPermissionResponse): ContactsPermission {
  if (isContactsPermissionAllowed(perm)) return 'granted';
  if (perm.status === 'denied' || perm.accessPrivileges === 'none') return 'denied';
  return 'undetermined';
}

function displayName(c: {
  fullName?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  emails?: { address?: string; email?: string }[] | null;
  phones?: { number?: string }[] | null;
  phoneNumbers?: { number?: string }[] | null;
}) {
  const fromParts = [c.givenName || c.firstName, c.familyName || c.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  const named = (c.fullName?.trim() || c.name?.trim() || fromParts).trim();
  if (named) return named;
  const email = (c.emails || [])
    .map((e) => String(e.address || e.email || '').trim())
    .find(Boolean);
  if (email) return email;
  const phones = c.phones || c.phoneNumbers || [];
  const phone = phones.find((p) => p.number)?.number?.trim();
  if (phone) return phone;
  return '';
}

function mapNewApiContact(c: {
  id?: string;
  fullName?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  emails?: { address?: string }[] | null;
  phones?: { number?: string }[] | null;
}, index: number): DeviceContact | null {
  const name = displayName(c);
  if (!name) return null;
  const { firstName, lastName } = splitName(name);
  return {
    id: c.id || `c-${name}-${index}`,
    name,
    firstName: c.givenName?.trim() || firstName,
    lastName: c.familyName?.trim() || lastName,
    emails: (c.emails || [])
      .map((e) => String(e.address || '').trim().toLowerCase())
      .filter(Boolean),
    phones: (c.phones || [])
      .map((p) => String(p.number || '').replace(/\D/g, ''))
      .filter((n) => n.length >= 7),
  };
}

/** Legacy expo-contacts fallback — more reliable on some devices/SDK builds. */
async function loadViaLegacy(): Promise<DeviceContact[]> {
  try {
    const Contacts = await import('expo-contacts/legacy');
    const pageSize = 100;
    const maxContacts = 500;
    const collected: DeviceContact[] = [];
    let pageOffset = 0;

    while (collected.length < maxContacts) {
      const { data, hasNextPage } = await Contacts.getContactsAsync({
        fields: [
          Contacts.Fields.Emails,
          Contacts.Fields.PhoneNumbers,
          Contacts.Fields.Name,
          Contacts.Fields.FirstName,
          Contacts.Fields.LastName,
        ],
        sort: Contacts.SortTypes.FirstName,
        pageSize,
        pageOffset,
      });
      if (!data?.length) break;
      for (const c of data) {
        const name = displayName({
          name: c.name,
          firstName: c.firstName,
          lastName: c.lastName,
          emails: c.emails as { email?: string }[] | undefined,
          phoneNumbers: c.phoneNumbers as { number?: string }[] | undefined,
        });
        if (!name) continue;
        const { firstName, lastName } = splitName(name);
        collected.push({
          id: c.id || `c-${name}-${collected.length}`,
          name,
          firstName: c.firstName?.trim() || firstName,
          lastName: c.lastName?.trim() || lastName,
          emails: (c.emails || [])
            .map((e: { email?: string }) => String(e.email || '').trim().toLowerCase())
            .filter(Boolean),
          phones: (c.phoneNumbers || [])
            .map((p: { number?: string }) => String(p.number || '').replace(/\D/g, ''))
            .filter((n: string) => n.length >= 7),
        });
        if (collected.length >= maxContacts) break;
      }
      if (!hasNextPage || data.length < pageSize) break;
      pageOffset += data.length;
    }
    return collected;
  } catch {
    return [];
  }
}

async function loadViaNewApi(): Promise<DeviceContact[]> {
  const {
    Contact,
    ContactField,
    ContactsSortOrder,
  } = await import('expo-contacts');

  const pageSize = 100;
  const maxContacts = 500;
  const collected: DeviceContact[] = [];
  let offset = 0;

  while (collected.length < maxContacts) {
    const batch = await Contact.getAllDetails(
      [
        ContactField.FULL_NAME,
        ContactField.GIVEN_NAME,
        ContactField.FAMILY_NAME,
        ContactField.EMAILS,
        ContactField.PHONES,
      ] as const,
      {
        limit: pageSize,
        offset,
        sortOrder: ContactsSortOrder.GivenName,
      }
    );
    if (!batch.length) break;
    for (const c of batch) {
      const mapped = mapNewApiContact(c, collected.length);
      if (mapped) collected.push(mapped);
      if (collected.length >= maxContacts) break;
    }
    if (batch.length < pageSize) break;
    offset += batch.length;
  }
  return collected;
}

/**
 * Load device contacts.
 * Tries SDK 58 class API first, then expo-contacts/legacy if empty/fail —
 * some devices grant permission but return [] from getAllDetails only.
 */
export async function loadDeviceContacts(): Promise<{
  ok: boolean;
  permission: ContactsPermission;
  accessPrivileges: ContactsAccessPrivileges;
  contacts: DeviceContact[];
  error?: string;
}> {
  if (Platform.OS === 'web') {
    return {
      ok: true,
      permission: 'denied',
      accessPrivileges: 'none',
      contacts: [],
      error: 'Contacts need the iOS or Android app.',
    };
  }

  try {
    const { getPermissionsAsync, requestPermissionsAsync } = await import('expo-contacts');

    let perm = (await getPermissionsAsync()) as ContactsPermissionResponse;

    if (!isContactsPermissionAllowed(perm) && perm.status === 'undetermined') {
      perm = (await requestPermissionsAsync()) as ContactsPermissionResponse;
    }

    const permission = mapPermission(perm);
    const accessPrivileges: ContactsAccessPrivileges = perm.accessPrivileges ?? 'unknown';

    if (permission !== 'granted') {
      return {
        ok: false,
        permission,
        accessPrivileges,
        contacts: [],
      };
    }

    let contacts: DeviceContact[] = [];
    let fetchError: string | undefined;

    try {
      contacts = await loadViaNewApi();
    } catch (e) {
      fetchError = e instanceof Error ? e.message : 'Could not load contacts';
    }

    // Fallback: empty or failed → legacy path (fixes device-to-device variance).
    if (!contacts.length) {
      const legacy = await loadViaLegacy();
      if (legacy.length) {
        contacts = legacy;
        fetchError = undefined;
      }
    }

    return {
      ok: true,
      permission: 'granted',
      accessPrivileges,
      contacts,
      error: contacts.length ? undefined : fetchError,
    };
  } catch (e) {
    return {
      ok: false,
      permission: 'denied',
      accessPrivileges: 'none',
      contacts: [],
      error: e instanceof Error ? e.message : 'Contacts unavailable',
    };
  }
}

/** iOS 18+ limited-access chooser — expands which contacts the app can read. */
export async function requestMoreContactsAccess(): Promise<DeviceContact[]> {
  if (Platform.OS === 'web') return [];
  try {
    const { Contact, ContactField } = await import('expo-contacts');
    const selected = await Contact.presentAccessPicker();
    if (!selected?.length) return [];

    const out: DeviceContact[] = [];
    for (const contact of selected) {
      const details = await contact.getDetails([
        ContactField.FULL_NAME,
        ContactField.GIVEN_NAME,
        ContactField.FAMILY_NAME,
        ContactField.EMAILS,
        ContactField.PHONES,
      ] as const);
      const mapped = mapNewApiContact(details, out.length);
      if (mapped) out.push({ ...mapped, id: contact.id || mapped.id });
    }
    return out;
  } catch {
    return [];
  }
}

export function contactToPerson(c: DeviceContact, matchedUserId?: string): Person {
  const id = matchedUserId || `contact:${c.id}`;
  // Keep the phone on the local Person so Known/Circle repeats can be blocked
  // even after a contact id is replaced by a server user id.
  const pendingPhone = (c.phones.find((p) => String(p).replace(/\D/g, '').length >= 10) || '').replace(
    /\D/g,
    ''
  );
  return {
    id,
    name: c.name,
    firstName: c.firstName,
    profession: 'Member',
    location: '',
    interests: [],
    bio: '',
    degree: 1,
    layer: 'known',
    source: 'contacts',
    howWeMet: 'Contacts',
    metAt: Date.now(),
    color: '#C4A574',
    initials: initialsFromName(c.name),
    photo: defaultAvatar(id),
    ...(pendingPhone ? { pendingPhone } : null),
  };
}

/** Up to five device contacts for a consentful Known preview (never sample data). */
export async function loadFiveContactPreviews(): Promise<
  | { ok: true; people: Person[] }
  | { ok: false; reason: 'permission' | 'empty' | 'unavailable'; message: string }
> {
  const res = await loadDeviceContacts();
  if (res.permission !== 'granted') {
    return {
      ok: false,
      reason: 'permission',
      message: 'Allow contacts to see people you already know.',
    };
  }
  if (res.error && !res.contacts.length) {
    return {
      ok: false,
      reason: 'unavailable',
      message: res.error || 'Contacts unavailable on this device.',
    };
  }
  if (!res.contacts.length) {
    return {
      ok: false,
      reason: 'empty',
      message: 'No contacts found. Add a few on your phone, or grant full contacts access.',
    };
  }
  const people = res.contacts
    .filter((c) => c.name.trim())
    .slice(0, 5)
    .map((c) => contactToPerson(c));
  return { ok: true, people };
}
