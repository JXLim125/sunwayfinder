import type { ReportRow } from "@/app/(member)/my-reports/my-reports-data";
import type { PublicItem } from "@/app/(public)/public-item";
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

/** What the public may see of the items at the security office, the newest first. */
export const ITEMS: PublicItem[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    ref_no: "F-9003",
    category: "umbrella",
    colours: ["blue"],
    found_place: "Library",
    found_on: "2026-12-03",
    has_photo: false,
    photo_state: "none",
    item_name: null,
    brand: null,
    description: "White dots and a wooden handle",
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    ref_no: "F-9002",
    category: "bottle",
    colours: ["green"],
    found_place: "Canteen",
    found_on: "2026-12-02",
    has_photo: false,
    photo_state: "none",
    item_name: null,
    brand: null,
    description: "Steel, with a dent",
  },
  {
    id: "00000000-0000-4000-8000-000000000103",
    ref_no: "F-9001",
    category: "wallet",
    colours: ["black"],
    found_place: "Main entrance",
    found_on: "2026-12-01",
    has_photo: false,
    photo_state: "none",
    item_name: null,
    brand: null,
    description: null,
  },
];

/** The reports of the student. */
export const REPORTS: ReportRow[] = [
  {
    kind: "lost",
    id: "00000000-0000-4000-8000-000000000201",
    ref_no: "L-9001",
    category: "mug",
    colours: ["red"],
    brand: null,
    description: "A small chip at the edge",
    place: "Library",
    happened_on: "2026-12-04",
    status: "open",
    created_at: "2026-12-04T04:00:00Z",
    item_name: null,
    has_photo: false,
    photo_state: "none",
    received_at: null,
    returned_at: null,
    found_item_ref: null,
    found_at: null,
    delete_reason: null,
  },
];

// The rows that staff read, as the database sends them.

/** So that the days on the shelf stay the same whenever the tests run. */
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

export const LOCATIONS = [
  { id: 1, kind: "shelf", label: "A-01", active: true },
  { id: 2, kind: "shelf", label: "A-02", active: true },
  { id: 3, kind: "shelf", label: "A-03", active: true },
  { id: 11, kind: "box", label: "Box 1", active: true },
];

const [UMBRELLA, BOTTLE, WALLET] = ITEMS;

function staffItem(item: PublicItem, status: "reported" | "stored", days: number, slot_id: number | null, box_id: number | null = null) {
  const at = daysAgo(days);
  const label = (id: number | null) => LOCATIONS.find((place) => place.id === id) ?? null;
  return {
    ...item,
    status,
    is_cash: false,
    tags: null,
    reporter_id: STUDENT.id,
    reporter: { login_id: STUDENT.login_id },
    received_at: status === "stored" ? at : null,
    received_by: status === "stored" ? SECURITY.id : null,
    created_at: at,
    slot_id,
    box_id,
    slot: label(slot_id),
    box: label(box_id),
    redacted_path: null,
    redaction_boxes: null,
    photo_status: "none",
    photo_by: null,
    photo_note: null,
    deleted_at: null,
    deleted_by: null,
    delete_reason: null,
  };
}

const BAG: PublicItem = { ...WALLET, id: "00000000-0000-4000-8000-000000000104", ref_no: "F-9004", category: "bag", colours: ["grey"], description: null };

/** One for each job of To do: asked for, on the shelf for 30 days, there for 90 days, and reported online. */
export const STAFF_ITEMS = [
  staffItem(UMBRELLA, "stored", 2, 1),
  staffItem(BOTTLE, "stored", 40, 2),
  staffItem(WALLET, "stored", 100, null, 11),
  staffItem(BAG, "reported", 1, null),
];

export const STAFF_REPORTS = REPORTS.map(({ place, happened_on, found_at, ...report }) => ({
  ...report,
  lost_place: place,
  lost_on: happened_on,
  photo_path: null,
  found_item_id: null,
  found_item: found_at,
  reporter_id: STUDENT.id,
  reporter: STUDENT,
  deleted_at: null,
  deleter: null,
}));

export const REQUESTS = [
  {
    id: "00000000-0000-4000-8000-000000000301",
    item_id: UMBRELLA.id,
    user_id: STUDENT.id,
    requester: STUDENT,
    guest_name: null,
    guest_phone: null,
    proof: "My name is inside the strap",
    status: "open",
    created_at: daysAgo(1),
  },
];

export const MOVEMENTS = [
  { id: 1, item_id: UMBRELLA.id, from_label: null, to_label: "A-01", reason: "received", moved_by: SECURITY.id, mover: SECURITY, moved_at: daysAgo(2) },
];

export const HISTORY = [
  { id: 1, actor_id: SECURITY.id, action: "receive_item", item_id: UMBRELLA.id, detail: "F-9003 into A-01", at: daysAgo(2), undo: null, hidden_at: null },
];
