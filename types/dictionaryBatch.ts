export type DictionaryBatch = {
  id: string;
  total: number;
  updated: number;
  failed: number;
  phase: "running" | "pausing" | "paused" | "done" | "changed" | "quota" | "error";
};
export type DictionaryStatus = {
  job?: DictionaryBatch;
  preview?: { queries: number; selection: string };
  canResume: boolean;
};
