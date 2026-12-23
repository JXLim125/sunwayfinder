// Student: 8 digits. Lecturer: S and 5 digits. Security and admin: SEC001, ADM001. Spaces and small letters do not matter.
export function parseLoginId(typed: unknown): string | null {
  if (typeof typed !== "string") return null;
  const id = typed.replace(/\s+/g, "").toUpperCase();
  return /^(\d{8}|S\d{5}|(SEC|ADM)\d{3})$/.test(id) ? id : null;
}

// The login service needs an address. It is never shown, and nothing is sent to it.
export const loginEmail = (loginId: string) => `${loginId.toLowerCase()}@campusfinder.example`;
