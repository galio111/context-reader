import {strict as assert} from "node:assert";
import test from "node:test";
import {experimentHits} from "../lib/experimentSearch";
test("matches literal punctuation, repeated words, and case across document fields",()=>{
  const fields=[{key:"p",text:"实验.A 实验.a"},{key:"note",text:"🧪.a"}];
  assert.deepEqual(experimentHits(fields,".a"),[
    {key:"p",start:2,end:4},{key:"p",start:7,end:9},{key:"note",start:2,end:4}]);
  assert.deepEqual(experimentHits(fields,"["),[]);
  assert.deepEqual(experimentHits(fields," "),[]);
});
