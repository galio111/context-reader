import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes, scryptSync } from "node:crypto";
import { matchesJournalPassword, openJournalVisit, closeJournalVisit, hasJournalVisit, journalMediaProof, allowsJournalMedia } from "../lib/journalVisits";

test("journal verification retains leading zeros and requires a configured verifier", async () => {
  const previous = process.env.JOURNAL_PASSWORD_VERIFIER;
  const salt = randomBytes(16);
  const sample = "000123";
  try {
    delete process.env.JOURNAL_PASSWORD_VERIFIER;
    await assert.rejects(matchesJournalPassword(sample));
    process.env.JOURNAL_PASSWORD_VERIFIER = salt.toString("hex") + ":" + scryptSync(sample, salt, 32).toString("hex");
    assert.equal(await matchesJournalPassword(sample), true);
    for (const wrong of ["00123", "123", 123, "000124", null]) assert.equal(await matchesJournalPassword(wrong), false);
  } finally {
    if (previous === undefined) delete process.env.JOURNAL_PASSWORD_VERIFIER;
    else process.env.JOURNAL_PASSWORD_VERIFIER = previous;
  }
});

test("visits and single-file media grants require the owner and close independently", () => {
  const first = openJournalVisit("owner");
  const second = openJournalVisit("owner");
  try {
    assert.notEqual(first, second);
    assert.equal(hasJournalVisit("owner", ""), false);
    assert.equal(hasJournalVisit("other", first), false);
    assert.equal(hasJournalVisit("owner", first), true);
    const photo = "a".repeat(64);
    const proof = journalMediaProof(first, photo);
    assert.ok(proof && !proof.includes(first));
    assert.equal(allowsJournalMedia("owner", photo, proof), true);
    assert.equal(allowsJournalMedia("other", photo, proof), false);
    assert.equal(allowsJournalMedia("owner", "b".repeat(64), proof), false);
    closeJournalVisit("other", first);
    assert.equal(hasJournalVisit("owner", first), true);
    closeJournalVisit("owner", first);
    assert.equal(hasJournalVisit("owner", first), false);
    assert.equal(allowsJournalMedia("owner", photo, proof), false);
    assert.equal(hasJournalVisit("owner", second), true);
  } finally {
    closeJournalVisit("owner", first); closeJournalVisit("owner", second);
  }
});
