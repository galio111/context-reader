import test from "node:test";
import assert from "node:assert/strict";
import { dailySleepTotals } from "../lib/intervalsSleep";

test("import only valid daily sleep totals and accept a corrected night",()=>{
  const rows=[
    {id:"2026-03-01",sleepSecs:7200},{id:"2026-03-01",sleepSecs:8100},
    {id:"2026-02-30",sleepSecs:60},{id:"2026-03-03",sleepSecs:null},
    {id:"2026-03-04",sleepSecs:0},{id:"2026-03-05",sleepSecs:86401},
    {id:"2026-02-01",sleepSecs:7200},{id:"2026-03-02",restingHR:60},
  ];
  assert.deepEqual(dailySleepTotals(rows,"2026-02-27","2026-03-07"),[{day:"2026-03-01",minutes:135}]);
  assert.throws(()=>dailySleepTotals({},"2026-03-01","2026-03-07"));
});
