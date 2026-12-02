import { randomBytes } from "node:crypto";

/**
 * The human check sits between the poll page and the ballot page (FR-06, FR-19).
 * It hands out a short-lived challenge and, once the check passes, a ticket that
 * the ballot submission spends. Everything lives in this process: a restart asks
 * the voter to check again, which is the same outcome as an expired ticket.
 */

/** A challenge is usable for five minutes from the moment the page asks for one. */
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** A ticket is usable for three minutes and opens exactly one ballot submission. */
const TICKET_TTL_MS = 3 * 60 * 1000;
/** Expired entries are swept at most once a minute, on the next call. */
const PRUNE_INTERVAL_MS = 60 * 1000;

type Entry = { expiresAt: number };

const challenges = new Map<string, Entry>();
const tickets = new Map<string, Entry>();
let lastPrunedAt = Date.now();

function prune(now: number): void {
  if (now - lastPrunedAt < PRUNE_INTERVAL_MS) return;
  lastPrunedAt = now;
  for (const [id, entry] of challenges) {
    if (entry.expiresAt <= now) challenges.delete(id);
  }
  for (const [value, entry] of tickets) {
    if (entry.expiresAt <= now) tickets.delete(value);
  }
}

export function issueChallenge(): { challengeId: string } {
  const now = Date.now();
  prune(now);
  const challengeId = randomBytes(16).toString("hex");
  challenges.set(challengeId, { expiresAt: now + CHALLENGE_TTL_MS });
  return { challengeId };
}

/**
 * The check itself always passes here; this stands in for Google reCAPTCHA, see
 * `docs/simulation-contract.md` SIM-04. A challenge is handed in once: passing it
 * removes it so one check cannot mint several tickets.
 */
export function passChallenge(challengeId: string): { ticket: string; expiresAt: string } | null {
  const now = Date.now();
  prune(now);
  const challenge = challenges.get(challengeId);
  challenges.delete(challengeId);
  if (!challenge || challenge.expiresAt <= now) return null;
  const ticket = randomBytes(32).toString("hex");
  const expiresAt = now + TICKET_TTL_MS;
  tickets.set(ticket, { expiresAt });
  return { ticket, expiresAt: new Date(expiresAt).toISOString() };
}

/** Checks a ticket without spending it, so a rejected ballot can be retried. */
export function validTicket(ticket: string): boolean {
  const now = Date.now();
  prune(now);
  const entry = tickets.get(ticket);
  return Boolean(entry && entry.expiresAt > now);
}

/** Spends a ticket. Unknown, expired and already used tickets all return false. */
export function consumeTicket(ticket: string): boolean {
  const now = Date.now();
  prune(now);
  const entry = tickets.get(ticket);
  if (!entry) return false;
  tickets.delete(ticket);
  return entry.expiresAt > now;
}
