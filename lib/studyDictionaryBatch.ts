import "server-only";
import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { accountFetch } from "./accountStore";
import type { DictionaryBatch, DictionaryStatus } from "@/types/dictionaryBatch";

const worker = "/app/dictionary-worker.mjs";
const root = "/app/dictionary-jobs";
const release = process.env.CONTEXT_READER_RELEASE_ID;
type Job = DictionaryBatch & { release: string; selection: string; checkpoint: string };
type Command = { action?: unknown; id?: unknown; selection?: unknown; queries?: unknown };
const active = (job?: Job) => job?.phase === "running" || job?.phase === "pausing";

// One Next server owns the child. An interrupted container leaves a resumable
// checkpoint, never an instruction to start generating on the next page load.
const runtime = globalThis as typeof globalThis & { dictionaryJob?: Job };
function save(job: Job, file: string) {
  writeFileSync(file + ".tmp", JSON.stringify(job), { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
function read(file: string): Job | undefined {
  if (runtime.dictionaryJob) return runtime.dictionaryJob;
  if (!existsSync(file)) return;
  const job: Job = JSON.parse(readFileSync(file, "utf8"));
  if (active(job)) job.phase = "paused";
  return job;
}
function launch(job: Job, file: string, env: NodeJS.ProcessEnv) {
  const cwd = root + "/" + job.id;
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  rmSync(cwd + "/pause", { force: true });
  job.phase = "running";
  save(job, file);
  const child = spawn(process.execPath, [worker, "run", job.release, String(job.total), job.selection, job.checkpoint],
    { cwd, env, stdio: ["ignore", "pipe", "ignore"] });
  runtime.dictionaryJob = job;
  let failure: DictionaryBatch["phase"] = "error";
  child.on("error", () => { failure = "error"; });
  createInterface({ input: child.stdout }).on("line", line => {
    try {
      const event = JSON.parse(line);
      if (event.event === "quota" || event.event === "changed") failure = event.event;
      if (event.counts) {
        job.updated = event.counts.updated;
        job.failed = event.completed - job.updated;
        save(job, file);
      }
    } catch { child.kill(); }
  });
  child.once("close", () => {
    job.phase = job.updated === job.total ? "done" : job.phase === "pausing" ? "paused" : failure;
    delete runtime.dictionaryJob;
    try { save(job, file); } catch { console.error("Dictionary job checkpoint unavailable"); }
  });
}

export async function dictionaryBatch(owner: string, command?: Command): Promise<DictionaryStatus | null> {
  if (!release || !/^\d{8}T\d{6}$/.test(release) || !existsSync(worker)) return null;
  const [row] = await accountFetch<{owner_id:string}[]>("personal_todo_workspace?singleton=eq.true&select=owner_id&limit=1");
  if (row?.owner_id !== owner || !/^[a-f0-9-]{36}$/.test(owner)) return null;
  const file = root + "/" + owner + ".json";
  const env = { ...process.env, DICTIONARY_JOB_OWNER: owner };
  let job = read(file);
  if (command && command.id === (job?.id ?? "")) {
    if (command.action === "pause" && job?.phase === "running") {
      writeFileSync(root + "/" + job.id + "/pause", "");
      job.phase = "pausing";
    } else if (!active(job)) {
      if (command.action === "start" && typeof command.queries === "number" && Number.isSafeInteger(command.queries)
        && command.queries > 0 && typeof command.selection === "string" && /^[a-f0-9]{64}$/.test(command.selection)) {
        job = { id: randomUUID(), total: command.queries, selection: command.selection, release,
          phase: "running", checkpoint: new Date().toISOString(), updated: 0, failed: 0 };
        launch(job, file, env);
      } else if (command.action === "resume" && job && job.release === release && job.phase !== "done" && job.phase !== "changed") {
        launch(job, file, env);
      }
    }
  }
  let preview;
  if (!active(job)) {
    const { stdout } = await promisify(execFile)(process.execPath, [worker, "plan", release], { env, timeout: 60000 });
    const { queries, selection } = JSON.parse(stdout);
    preview = { queries, selection };
    job = read(file);
  }
  const canResume = !!job && !active(job) && job.release === release && !["done","changed"].includes(job.phase);
  return { preview, canResume, job: job && { id: job.id, total: job.total, updated: job.updated, failed: job.failed, phase: job.phase } };
}
