import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const builds = new Map();
const preparing = new Map();
let background = Promise.resolve();
function objectUrl(owner, id, page, full) {
  if (!/^[a-f\d-]{36}$/i.test(owner) || !/^[a-f\d]{64}$/.test(id))
    throw Error("Invalid research document");
  if (page !== undefined && (!Number.isInteger(page) || page < 1 || page > 500))
    throw Error("Invalid research page");
  const path =
    page === undefined
      ? id + ".pdf"
      : "reading-v2/" + id + "/" + page + (full ? "-original" : "") + ".pdf";
  return (
    process.env.SUPABASE_URL +
    "/storage/v1/object/private-reading-documents/" +
    owner +
    "/research/" +
    path
  );
}
function headers() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { apikey: key, Authorization: "Bearer " + key };
}
async function storage(url, options = {}) {
  return fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(120000),
    ...options,
    headers: { ...headers(), ...options.headers },
  });
}
async function sourceFolder(owner, id) {
  const response = await storage(objectUrl(owner, id));
  if (!response.ok) throw Error("Research source unavailable");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 50 * 1024 * 1024)
    throw Error("Invalid original size");
  const dir = await mkdtemp(join(tmpdir(), "research-pdf-"));
  try {
    await writeFile(join(dir, "source.pdf"), bytes);
    return dir;
  } catch (e) {
    await rm(dir, { recursive: true, force: true });
    throw e;
  }
}
async function derive(dir, n, full) {
  const page = join(dir, n + "-source.pdf"),
    out = join(dir, n + "-reading.pdf");
  // Separate page selection from subsetting. MuPDF's font subsetting needs
  // the page index of the isolated document (page one).
  await run(
    "mutool",
    ["clean", "-gg", "-z", join(dir, "source.pdf"), page, String(n)],
    { timeout: 60000 },
  );
  if (full) return readFile(page);
  await run(
    "mutool",
    [
      "clean",
      "-gg",
      "-z",
      "-f",
      "-S",
      "--color-image-subsample-dpi",
      "160,130",
      "--gray-image-subsample-dpi",
      "160,130",
      "--color-image-recompress-method",
      "jpeg:80",
      "--gray-image-recompress-method",
      "jpeg:80",
      page,
      out,
    ],
    { timeout: 60000 },
  );
  return readFile(out);
}
async function build(owner, id, n, full, dir) {
  const url = objectUrl(owner, id, n, full);
  const previous = builds.get(url);
  if (previous) return previous;
  const job = (async () => {
    const work = dir ?? (await sourceFolder(owner, id));
    try {
      const bytes = await derive(work, n, full);
      const result = await storage(url, {
        method: "POST",
        headers: { "content-type": "application/pdf", "x-upsert": "true" },
        body: bytes,
      });
      if (!result.ok) throw Error("Unable to persist reading page");
      return bytes;
    } finally {
      if (!dir) await rm(work, { recursive: true, force: true });
    }
  })();
  builds.set(url, job);
  try {
    return await job;
  } finally {
    builds.delete(url);
  }
}
export async function researchPage(owner, id, n, full = false) {
  const stored = await storage(objectUrl(owner, id, n, full));
  if (stored.ok && stored.body) return stored.body;
  await stored.body?.cancel();
  return new Uint8Array(await build(owner, id, n, full));
}
export function prepareResearchPages(owner, id, count) {
  if (!Number.isInteger(count) || count < 1 || count > 500)
    throw Error("Invalid research document length");
  const key = objectUrl(owner, id);
  if (preparing.has(key)) return preparing.get(key);
  const job = background.then(async () => {
    const dir = await sourceFolder(owner, id);
    try {
      for (let n = 1; n <= count; n++) {
        const check = await storage(objectUrl(owner, id, n, false), {
          method: "HEAD",
        });
        if (!check.ok) await build(owner, id, n, false, dir);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  preparing.set(key, job);
  background = job.catch(() => {});
  return job.finally(() => preparing.delete(key));
}

// Thumbnail traffic never needs the original or a full PDF transfer to the browser.
const thumbnails = new Map(),
  drawing = new Map();
let drawQueue = Promise.resolve();
export function researchThumbnail(owner, id, n) {
  const key = objectUrl(owner, id, n, false);
  if (thumbnails.has(key)) return Promise.resolve(thumbnails.get(key));
  if (drawing.has(key)) return drawing.get(key);
  const job = drawQueue.then(async () => {
    const page = await researchPage(owner, id, n);
    const dir = await mkdtemp(join(tmpdir(), "research-thumb-"));
    try {
      const source = join(dir, "page.pdf"),
        output = join(dir, "thumb.png");
      await writeFile(
        source,
        new Uint8Array(await new Response(page).arrayBuffer()),
      );
      await run(
        "mutool",
        ["draw", "-q", "-w", "148", "-h", "200", "-o", output, source, "1"],
        { timeout: 30000 },
      );
      const image = new Uint8Array(await readFile(output));
      if (image.byteLength <= 128 * 1024) {
        if (thumbnails.size >= 192)
          thumbnails.delete(thumbnails.keys().next().value);
        thumbnails.set(key, image);
      }
      return image;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  drawing.set(key, job);
  drawQueue = job.catch(() => {});
  return job.finally(() => drawing.delete(key));
}
