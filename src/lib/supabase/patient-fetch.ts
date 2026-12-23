import "server-only";

/**
 * Node's fetch closes a connection after 4 seconds of quiet, and a new one to Supabase costs a photo about 50 ms on
 * Vercel. Supabase leaves a quiet one open for more than 280 seconds (both measured).
 */
const QUIET_MS = 120_000;

/**
 * Where Node keeps the agent of its own fetch: Node 24 at the first place, Node 26 (Vercel) at the second, with only a
 * wrapper at the first. The class of the agent is otherwise only in the `undici` package, which this site does not have.
 */
const NODE_AGENTS = [Symbol.for("undici.globalDispatcher.1"), Symbol.for("undici.globalDispatcher.2")];

let agent: object | undefined;

function patientAgent(): object | undefined {
  if (agent) return agent;
  const places = globalThis as unknown as Record<symbol, object | undefined>;
  const own = NODE_AGENTS.map((place) => places[place]).find((each) => each?.constructor.name === "Agent");
  if (own) {
    agent = new (own.constructor as new (options: object) => object)({ keepAliveTimeout: QUIET_MS });
  }
  return agent;
}

/**
 * The normal fetch with connections of its own that stay open longer, and exactly the normal fetch when Node changes how
 * it keeps its agent. Only for reading: a connection that broke in the quiet time fails the next request, and Supabase's
 * client repeats a failed read of the database but not a write.
 */
export const patientFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, dispatcher: patientAgent() } as RequestInit);
