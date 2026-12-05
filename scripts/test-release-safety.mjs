import { spawnSync } from "node:child_process";

for (const [command, args] of [
  [process.platform === "win32" ? "python" : "python3", ["ops/mainland/test-retain-next-static.py"]],
  [process.platform === "win32" ? "python" : "python3", ["tests/test_journal_import.py"]],
  [process.execPath, ["--import", "./scripts/test-server-context.mjs", "--import", "tsx", "--test", "tests/reader-load-recovery.test.tsx",
    "tests/dot-archive.test.ts", "tests/personal-hub.test.ts", "tests/personal-journal.test.ts", "tests/watch-metrics.test.ts", "tests/intervals-sleep.test.ts", "tests/intervals-connection.test.ts"]],
]) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
