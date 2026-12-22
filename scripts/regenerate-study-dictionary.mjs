// Execute inside the mainland application container through study-dictionary-batch.py.
import { existsSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

const origin = 'https://context-reader.com';
const internal = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(internal, 'http://supabase-api:8000');
assert.ok(serviceKey);
const [, , mode, expectedRelease, expectedCount, expectedSelection, checkpoint] = process.argv;
const web = process.env.DICTIONARY_JOB_OWNER;
const paused = () => web && existsSync('pause');
const stamp = new Date().toISOString();
const normalize = query => query.trim().replace(/\s+/g, ' ').normalize('NFKC').toLocaleLowerCase('en');
const say = (event, extra = {}) => console.log(JSON.stringify({ event, ...extra }));
const serviceHeaders = { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' };

async function database(path, body) {
  const response = await fetch(internal + path, {
    method: body ? 'POST' : 'GET', headers: serviceHeaders,
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw Error('internal service ' + path.split('?')[0] + ' HTTP ' + response.status);
  return response.json();
}

function rowsPath(owner, kind, params = {}) {
  return '/rest/v1/user_data_objects?' + new URLSearchParams({
    user_id: 'eq.' + owner, kind: 'eq.' + kind, deleted_at: 'is.null', ...params,
  });
}

async function pageRows(owner, kind, extra) {
  const rows = [];
  for (let offset = 0; ; offset += 250) {
    const page = await database(rowsPath(owner, kind, {
      order: 'object_key.asc', limit: '250', offset: String(offset), ...extra,
    }));
    rows.push(...page);
    if (page.length < 250) return rows;
  }
}

function completeExamples(result) {
  return result?.inputStatus !== 'misspelled' && result?.senses?.length > 0 &&
    result.senses.every(sense => (sense.exampleEnglish?.trim() && sense.exampleChinese?.trim() &&
      sense.additionalExamples?.length >= 1 && sense.additionalExamples.length <= 2));
}

async function main() {
  const owners = await database('/rest/v1/personal_todo_workspace?singleton=eq.true&select=owner_id');
  assert.equal(owners.length, 1);
  const owner = owners[0].owner_id;
  if (web) assert.equal(owner, web);
  assert.match(owner, /^[0-9a-f-]{36}$/);
  const app = await (await fetch(origin + '/api/connectivity', { signal: AbortSignal.timeout(15000) })).json();
  assert.equal(app.backendMode, 'mainland_internal');
  assert.match(expectedRelease, /^\d{8}T\d{6}$/);
  assert.equal(app.releaseId, expectedRelease);

  const vocabulary = await pageRows(owner, 'vocabulary', { select: 'object_key,payload,server_version' });
  const targets = new Map();
  for (const row of vocabulary) {
    const entry = row.payload;
    if (entry?.id !== row.object_key || typeof entry.sourceSentence !== 'string' || entry.sourceSentence.trim() ||
        !['basic_en_to_cn', 'basic_cn_to_en_dictionary'].includes(entry.anki?.cardMode)) continue;
    const query = entry.dictionaryResult?.query ||
      (entry.anki.cardMode === 'basic_cn_to_en_dictionary' ? entry.anki.basicCue : entry.word);
    if (typeof query !== 'string' || !normalize(query)) continue;
    const key = normalize(query);
    const target = targets.get(key) ?? { query: query.trim().replace(/\s+/g, ' '), cardIds: [], original: [] };
    target.cardIds.push(row.object_key);
    target.original.push(row);
    targets.set(key, target);
  }
  if (web && mode === 'run' && existsSync('before.json')) {
    const prior = JSON.parse(readFileSync('before.json', 'utf8'));
    assert.equal(prior.owner, owner);
    const ids = new Set(prior.vocabulary.map(row => row.object_key));
    for (const [key, target] of targets) {
      target.original = target.original.filter(row => ids.has(row.object_key));
      target.cardIds = target.original.map(row => row.object_key);
      if (!target.cardIds.length) targets.delete(key);
    }
  }
  const selection = createHash('sha256').update(JSON.stringify(
    [...targets].map(([query, { cardIds }]) => [query, cardIds])
  )).digest('hex');
  if (mode === 'plan') {
    say('plan', { release: app.releaseId, queries: targets.size, selection,
      cards: [...targets.values()].reduce((total, item) => total + item.cardIds.length, 0) });
    return;
  }
  if (web && (targets.size !== Number(expectedCount) || selection !== expectedSelection)) {
    say('changed');
    throw Error('vocabulary changed');
  }
  assert.ok(Number(expectedCount) > 0 && targets.size === Number(expectedCount), 'target count changed since review');
  assert.equal(selection, expectedSelection, 'vocabulary selection changed since review');
  if (mode === 'backup' || (web && mode === 'run' && !existsSync('before.json'))) {
    const cache = await pageRows(owner, 'preferences', {
      select: 'object_key,payload,server_version', object_key: 'like.standalone-dictionary-cache:*',
    });
    const keys = new Set([...targets.keys()].map(query => 'standalone-dictionary-cache:' + encodeURIComponent(query)));
    const backup = JSON.stringify({ capturedAt: stamp, owner, vocabulary: [...targets.values()].flatMap(t => t.original),
      dictionaryCache: cache.filter(row => keys.has(row.object_key)) });
    if (!web) {
      await new Promise(resolve => process.stdout.write(backup + '\n', resolve));
      return;
    }
    writeFileSync('before.tmp', backup, { mode: 0o600, flush: true });
    renameSync('before.tmp', 'before.json');
  }
  assert.equal(mode, 'run');
  assert.ok(Number.isFinite(Date.parse(checkpoint)), 'missing backup checkpoint');
  const alreadyUpdated = target => target.original.every(({ payload }) =>
    payload.dictionaryUpdatedAt >= checkpoint && completeExamples(payload.dictionaryResult)
  );
  const entries = [...targets];
  const pending = entries.map(([key, target], index) => ({ key, target, index }))
    .filter(({ target }) => !alreadyUpdated(target));
  const resumed = entries.length - pending.length;
  if (!pending.length) {
    say('finished', { completed: resumed, total: entries.length, counts: { updated: resumed }, stopped: false });
    return;
  }
  const authData = await database('/auth/v1/admin/users/' + owner);
  const user = authData.user || authData;
  assert.equal(user.id, owner);
  const link = await database('/auth/v1/admin/generate_link', { type: 'magiclink', email: user.email });
  let token = await database('/auth/v1/verify', { type: 'magiclink', token_hash: link.properties?.hashed_token ?? link.hashed_token });
  assert.equal(token.user.id, owner);
  let refreshedAt = Date.now();
  let refreshing;
  async function accountHeaders() {
    if (Date.now() - refreshedAt > (Number(token.expires_in || 3600) - 120) * 1000) {
      refreshing ??= database('/auth/v1/token?grant_type=refresh_token', { refresh_token: token.refresh_token })
        .then(next => { assert.equal(next.user.id, owner); token = next; refreshedAt = Date.now(); })
        .finally(() => { refreshing = undefined; });
      await refreshing;
    }
    // The API uses the existing signed-in cookie and normal usage reservation.
    return { Cookie: 'context_reader_access=' + token.access_token, Origin: origin,
      'Content-Type': 'application/json', 'X-Context-Account': owner };
  }

  const session = await (await fetch(origin + '/api/auth/session', { headers: await accountHeaders(),
    signal: AbortSignal.timeout(20000) })).json();
  assert.equal(session.account?.profile?.userId, owner);
  const balance = session.account.usage?.find(item => item.metricKey === 'lookup_generation');
  if (balance && Number.isFinite(balance.remaining) && balance.remaining < pending.length) {
    say('quota');
    throw Error('daily usage too low');
  }
  say('started', { total: targets.size, resumed, plan: session.account.plan?.id, concurrency: 4, startedAt: stamp });

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function regenerate(key, target) {
    for (let attempt = 0; attempt < 4; attempt++) {
      let response;
      const actionId = randomUUID();
      try {
        response = await fetch(origin + '/api/dictionary-stream', {
          method: 'POST', headers: { ...await accountHeaders(), 'X-Context-Action-Id': actionId },
          body: JSON.stringify({ query: target.query }), signal: AbortSignal.timeout(65000),
        });
      } catch { return { status: 'uncertain', actionId }; }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        if ((data?.code === 'local_concurrency' || response.status === 429 && !data?.quota) && attempt < 3) {
          await sleep(3000 * (attempt + 1));
          continue;
        }
        return { status: 'http-' + response.status, actionId };
      }
      const text = await response.text().catch(() => '');
      const events = text.split(/\r?\n/).flatMap(line => {
        try { return [JSON.parse(line)]; } catch { return []; }
      });
      const snapshot = events.find(event => event.type === 'savedDictionary')?.snapshot;
      if (!snapshot || snapshot.normalizedQuery !== key || snapshot.updatedAt < stamp) return { status: 'unconfirmed', actionId };
      if (!completeExamples(snapshot.result)) return { status: 'examples-incomplete', actionId };

      for (const cardId of target.cardIds) {
        const [row] = await database(rowsPath(owner, 'vocabulary', {
          select: 'payload', object_key: 'eq.' + cardId, limit: '1',
        }));
        const card = row?.payload;
        const original = target.original.find(entry => entry.object_key === cardId).payload;
        if (card?.id !== cardId || card.createdAt !== original.createdAt ||
          card.anki?.ankiNoteId !== original.anki?.ankiNoteId ||
          card.anki?.ankiImportedAt !== original.anki?.ankiImportedAt ||
          card.anki?.cardMode !== original.anki?.cardMode ||
          typeof card.dictionaryUpdatedAt !== 'string' || card.dictionaryUpdatedAt < snapshot.updatedAt ||
          !completeExamples(card.dictionaryResult)) return { status: 'projection-unconfirmed', actionId };
      }
      return { status: 'updated', actionId };
    }
  }

  const totals = { updated: resumed };
  let count = resumed;
  let fatal = false;
  async function handle({ key, target, index }) {
    let status;
    try { status = await regenerate(key, target); }
    catch { status = { status: 'verification-error' }; }
    totals[status.status] = (totals[status.status] || 0) + 1;
    count++;
    if (status.status !== 'updated') say('entry-needs-review', { index, ...status });
    if (web || count <= 3 || count % 25 === 0) say('progress', { completed: count, total: entries.length, counts: totals });
    if (['http-401', 'http-403', 'http-429'].includes(status.status)) fatal = true;
    return status.status;
  }

  const pilotSize = web ? 0 : Math.min(3, pending.length);
  for (let i = 0; i < pilotSize; i++) assert.equal(await handle(pending[i]), 'updated', 'pilot update failed');
  let cursor = pilotSize;
  async function worker() {
    while (!fatal && !paused() && cursor < pending.length) {
      const index = cursor++;
      await handle(pending[index]);
      await sleep(200);
      if (count - resumed >= 25 && (totals.updated || 0) / count < 0.9) fatal = true;
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  say('finished', { completed: count, total: entries.length, counts: totals, stopped: fatal, startedAt: stamp });
  if (fatal || totals.updated !== entries.length) process.exitCode = 2;
}

await main();
