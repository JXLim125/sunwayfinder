import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import type { ReportRow } from "@/app/(member)/my-reports/my-reports-data";
import type { PublicItem } from "@/app/(public)/public-item";
import { loginEmail } from "@/app/login/login-id";
import { PASSWORD, PEOPLE, type Person } from "./people";
import { SETTINGS } from "./settings";

export interface StandInData {
  items: PublicItem[];
  reports: ReportRow[];
  locations: object[];
  staffItems: object[];
  staffReports: object[];
  requests: object[];
  movements: object[];
  history: object[];
  staffNumbers: { received_this_month: number; returned_this_month: number };
}

const place = (id: number, kind: "shelf" | "box", label: string) => ({ id, kind, label, active: true });

/** No items, and the free places that supabase/migrations/0001_init.sql makes: 40 slots and 5 boxes. */
export const EMPTY_DATA: StandInData = {
  items: [],
  reports: [],
  locations: [
    ...Array.from({ length: 40 }, (_, n) => place(n + 1, "shelf", `${"ABCD"[Math.floor(n / 10)]}-${String((n % 10) + 1).padStart(2, "0")}`)),
    ...Array.from({ length: 5 }, (_, n) => place(n + 41, "box", `Box ${n + 1}`)),
  ],
  staffItems: [],
  staffReports: [],
  requests: [],
  movements: [],
  history: [],
  staffNumbers: { received_this_month: 0, returned_this_month: 0 },
};

interface Request {
  /** Null for a visitor. */
  person: Person | null;
  /** Staff, or the site with its secret key. */
  staff: boolean;
  args: Record<string, unknown>;
  query: URLSearchParams;
}

// The login tokens are signed like the real ones, with a key that is new in every run.
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const base64 = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");

function sessionOf({ id }: Person) {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const claims = { sub: id, session_id: randomUUID(), role: "authenticated", aud: "authenticated", exp: expires_at };
  const signed = `${base64({ alg: "ES256", kid: "made-up", typ: "JWT" })}.${base64(claims)}`;
  const signature = sign("sha256", Buffer.from(signed), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return { access_token: `${signed}.${signature}`, token_type: "bearer", expires_in: 3600, expires_at, refresh_token: randomUUID(), user: { id } };
}

/** A visitor sends his key and no token. */
function personOf({ headers }: IncomingMessage): Person | null {
  const claims = headers.authorization?.split(".")[1];
  const id = claims && JSON.parse(Buffer.from(claims, "base64url").toString()).sub;
  return PEOPLE.find((person) => person.id === id) ?? null;
}

const found = (items: PublicItem[], { search, category }: Request["args"]) =>
  items.filter((item) => {
    const words = [item.ref_no, item.category, ...item.colours, item.found_place, item.description].join(" ").toLowerCase();
    return (!category || item.category === category) && String(search ?? "").toLowerCase().split(/\s+/).every((word) => words.includes(word));
  });

const FILTER = /^(not\.)?(eq|is|in|gte|lte)\.(.*)$/;
const NOT_FILTERS = ["select", "order", "offset", "limit"];

/** The rows of a table that fit the filters of the address, as PostgREST reads them. `undefined` for an unknown filter. */
function select(table: object[], query: URLSearchParams) {
  let rows = table as Record<string, unknown>[];
  for (const [column, filter] of query) {
    if (NOT_FILTERS.includes(column)) continue;
    const [, not, operator, value] = FILTER.exec(filter) ?? [];
    if (!operator || (operator === "is" && value !== "null")) return undefined;
    const fits = (field: unknown) => {
      if (operator === "is") return field == null;
      if (operator === "in") return value.slice(1, -1).split(",").includes(String(field));
      if (operator === "eq") return String(field) === value;
      const [a, b] = typeof field === "number" ? [field, Number(value)] : [String(field), value];
      return operator === "gte" ? a >= b : a <= b;
    };
    rows = rows.filter((row) => fits(row[column]) !== Boolean(not));
  }
  // The count is in this header, for the pages that ask for it.
  const range = rows.length ? `0-${rows.length - 1}` : "*";
  return Response.json(rows, { headers: { "content-range": `${range}/${rows.length}` } });
}

/** A read of a table that only staff may read. */
const forStaff =
  (table: object[]) =>
  ({ staff, query }: Request) =>
    staff ? select(table, query) : undefined;

/**
 * What the stand-in knows. A new answer is one more line: the method and the path, and what Supabase would send. A
 * `Response` is for another status than 200. `undefined` means "not known", for example for a visitor who asks for what
 * only a person with a login may read. Whatever is not known answers 501.
 */
function answersFor(data: StandInData): Record<string, (request: Request) => unknown> {
  return {
    "GET /auth/v1/health": () => ({}),
    "GET /auth/v1/.well-known/jwks.json": () => ({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "made-up", alg: "ES256", use: "sig" }] }),
    "POST /auth/v1/token": ({ query, args }) => {
      if (query.get("grant_type") !== "password") return undefined;
      const person = PEOPLE.find(({ login_id }) => loginEmail(login_id) === args.email);
      return person && args.password === PASSWORD
        ? sessionOf(person)
        : Response.json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, { status: 400 });
    },
    "POST /auth/v1/logout": () => new Response(null, { status: 204 }),
    "POST /rest/v1/rpc/login_check": () => true,
    "POST /rest/v1/rpc/login_result": () => null,
    "GET /rest/v1/login_attempts": () => [],
    // Everybody with a login may read the own profile, and staff all of them.
    "GET /rest/v1/profiles": ({ person, staff, query }) => (staff || (person && query.get("id") === `eq.${person.id}`) ? select(PEOPLE, query) : undefined),
    "GET /rest/v1/locations": forStaff(data.locations),
    "GET /rest/v1/items": forStaff(data.staffItems),
    "GET /rest/v1/lost_reports": forStaff(data.staffReports),
    "GET /rest/v1/owner_requests": forStaff(data.requests),
    "GET /rest/v1/movements": forStaff(data.movements),
    "GET /rest/v1/cash_records": forStaff([]),
    "GET /rest/v1/claims": forStaff([]),
    "GET /rest/v1/activity_log": forStaff(data.history),
    "HEAD /rest/v1/activity_log": forStaff(data.history),
    "POST /rest/v1/rpc/staff_numbers": ({ staff }) => (staff ? [data.staffNumbers] : undefined),
    "POST /rest/v1/rpc/list_public_items": ({ args }) => found(data.items, args).slice((Number(args.page ?? 1) - 1) * 12, Number(args.page ?? 1) * 12),
    "POST /rest/v1/rpc/count_public_items": ({ args }) => found(data.items, args).length,
    "POST /rest/v1/rpc/public_item": ({ args }) => data.items.filter(({ ref_no }) => ref_no === args.ref),
    "POST /rest/v1/rpc/my_reports": ({ person }) => (person ? (person.role === "member" ? data.reports : []) : undefined),
    "POST /rest/v1/rpc/my_requests": ({ person }) => (person ? [] : undefined),
    "POST /rest/v1/rpc/my_notices": ({ person }) => (person ? [] : undefined),
  };
}

async function answer(answers: Record<string, (request: Request) => unknown>, request: IncomingMessage, url: URL): Promise<Response> {
  const known = answers[`${request.method} ${url.pathname}`];
  const body = await text(request);
  const person = personOf(request);
  const staff = request.headers.apikey === SETTINGS.SUPABASE_SECRET_KEY || (person !== null && person.role !== "member");
  const value = known?.({ person, staff, args: body ? JSON.parse(body) : {}, query: url.searchParams });
  if (value instanceof Response) return value;
  return value === undefined ? Response.json({ message: "The stand-in does not know this request" }, { status: 501 }) : Response.json(value);
}

/** Takes the place of Supabase, for this computer only. `unknown`: every request that it could not answer. */
export async function startStandIn(port: number, data: StandInData = EMPTY_DATA) {
  const answers = answersFor(data);
  const unknown = new Set<string>();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://stand-in");
    const result = await answer(answers, request, url).catch((cause) => Response.json({ message: String(cause) }, { status: 501 }));
    if (result.status === 501) unknown.add(`${request.method} ${url.pathname}${url.search}`);
    response.writeHead(result.status, Object.fromEntries(result.headers)).end(await result.text());
  });
  await new Promise<void>((ready, failed) => server.once("error", failed).listen(port, "127.0.0.1", ready));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    unknown,
    close() {
      server.closeAllConnections();
      return new Promise((closed) => server.close(closed));
    },
  };
}
