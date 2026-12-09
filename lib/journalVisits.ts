import "server-only";
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const idleLimit = 24 * 60 * 60 * 1000;
type Visit = { owner: string; mediaId: string; lastSeen: number };
const runtime = globalThis as typeof globalThis & { journalVisits?: Map<string, Visit> };
const visits = runtime.journalVisits ??= new Map<string, Visit>();

export async function matchesJournalPassword(password: unknown) {
  const verifier = process.env.JOURNAL_PASSWORD_VERIFIER;
  if (!verifier || !/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(verifier)) throw new Error("Missing journal verifier");
  if (typeof password !== "string" || !/^\d{1,64}$/.test(password)) return false;
  const [salt, digest] = verifier.split(":");
  const actual = await derive(password, Buffer.from(salt, "hex"), 32) as Buffer;
  return timingSafeEqual(actual, Buffer.from(digest, "hex"));
}

export function openJournalVisit(owner: string) {
  for (const [key, v] of visits) if (Date.now() - v.lastSeen > idleLimit) visits.delete(key);
  const oldest = visits.keys().next().value;
  if (visits.size >= 128 && oldest) visits.delete(oldest);
  const key = randomBytes(32).toString("hex");
  visits.set(key, { owner, mediaId: randomBytes(16).toString("hex"), lastSeen: Date.now() });
  return key;
}

export function hasJournalVisit(owner: string, key: string) {
  const visit = visits.get(key);
  if (!visit || visit.owner !== owner) return false;
  if (Date.now() - visit.lastSeen > idleLimit) { visits.delete(key); return false; }
  visit.lastSeen = Date.now();
  return true;
}

export function closeJournalVisit(owner: string, key: string) {
  if (visits.get(key)?.owner === owner) visits.delete(key);
}

// Native image/video requests need range support. Each URL authorizes one file
// and expires with its visit. The full visit credential stays in request headers.
export function journalMediaProof(key: string, digest: string) {
  const visit = visits.get(key);
  if (!visit) return "";
  return visit.mediaId + "." + createHmac("sha256", key).update(digest).digest("hex");
}

export function allowsJournalMedia(owner: string, digest: string, proof: string) {
  if (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(proof)) return false;
  for (const [key, v] of visits) {
    if (v.mediaId === proof.slice(0, 32) && hasJournalVisit(owner, key)) {
      return timingSafeEqual(Buffer.from(proof), Buffer.from(journalMediaProof(key, digest)));
    }
  }
  return false;
}

// Only the experiment document API issues these proofs. Binding each proof to
// the owner and file keeps daily journal attachments behind the visit check.
export function experimentFileProof(owner: string, digest: string) {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret) throw new Error("Experiment file signing secret unavailable");
  return createHmac("sha256", secret).update("experiment-file-v1\0" + owner + "\0" + digest).digest("hex");
}

export function allowsExperimentFile(owner: string, digest: string, proof: string) {
  if (!/^[a-f0-9]{64}$/.test(proof)) return false;
  return timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(experimentFileProof(owner, digest), "hex"));
}
