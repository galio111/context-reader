import test from "node:test";
import assert from "node:assert/strict";
import { personalRoute,safeReturnPath } from "../lib/personalRoutes";
import { parseSleep } from "../lib/personalSleep";
test("new surfaces and APIs default to owner-only access",()=>{
  for(const p of ["/","/english","/api/research","/api/admin/session","/health","/connections","/api/personal/connection","/new-feature","/api/new-feature"]) assert.equal(personalRoute(p,"GET"),"owner");
  for(const p of ["/api/auth/adopt-session","/api/auth/phone-register","/api/auth/accounts"]) assert.equal(personalRoute(p,"POST"),"closed");
  assert.equal(personalRoute("/api/extension/execute/explain","POST"),"self");
});
test("return destinations retain authorized bookmarks",()=>{
  for(const p of ["//elsewhere.invalid","/\\elsewhere.invalid","/api/auth/logout","https://elsewhere.invalid"]) assert.equal(safeReturnPath(p),"/");
  assert.equal(safeReturnPath("/research?paper=abc"),"/research?paper=abc");
});
test("sleep uses Shanghai wake date and separates time in bed from time asleep",()=>{
  const input={start:"2026-12-04T23:30",end:"2026-12-05T07:00",minutes:"400",source:"huawei-manual"};
  assert.equal(parseSleep(input)?.wake_day,"2026-12-05");
  assert.equal(parseSleep({...input,minutes:""})?.asleep_minutes,null);
  for(const values of [{minutes:451},{end:input.start},{end:"2026-02-30T07:00"},{source:"auto"},{minutes:0}]) assert.equal(parseSleep({...input,...values}),null);
});
