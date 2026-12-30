import type { Role } from "@/lib/types";

export const PASSWORD = "made-up-password";

export interface Person {
  id: string;
  login_id: string;
  full_name: string;
  role: Role;
}

export const STUDENT: Person = { id: "00000000-0000-4000-8000-000000000001", login_id: "99999901", full_name: "Test Student", role: "member" };
export const SECURITY: Person = { id: "00000000-0000-4000-8000-000000000002", login_id: "SEC999", full_name: "Test Security", role: "security" };
export const ADMIN: Person = { id: "00000000-0000-4000-8000-000000000003", login_id: "ADM999", full_name: "Test Admin", role: "admin" };
export const PEOPLE = [STUDENT, SECURITY, ADMIN];
