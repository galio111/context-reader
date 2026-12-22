import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('plan is read-only, full refresh backs up and replaces old results, resume skips saved entries', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'dictionary-test-'));
  const worker = fileURLToPath(new URL('../scripts/regenerate-study-dictionary.mjs', import.meta.url));
  const owner = '11111111-1111-1111-1111-111111111111';
  const release = '20261222T000000';
  const mock = `
    import {writeFileSync,readFileSync,appendFileSync,existsSync} from 'node:fs';
    const owner=process.env.DICTIONARY_JOB_OWNER;
    const result={senses:[{exampleEnglish:'An example.',exampleChinese:'例句',additionalExamples:[{}]}]};
    const cards=['one','two','three','four','five','six','context'].map(id=>({object_key:id,payload:{
      word:id,id,sourceSentence:id==='context'?'Some context.':'',anki:{cardMode:'basic_en_to_cn'},
      dictionaryResult:result,dictionaryUpdatedAt:'2025-01-01T00:00:00Z'
    }}));
    const rows=existsSync('rows')?JSON.parse(readFileSync('rows')):cards;
    globalThis.fetch=async (url,options)=>{
      const {pathname,searchParams}=new URL(url);
      const json=Response.json;
      if(pathname.endsWith('personal_todo_workspace'))return json([{owner_id:owner}]);
      if(pathname.endsWith('connectivity'))return json({backendMode:'mainland_internal',releaseId:'20261222T000000'});
      if(pathname.endsWith('user_data_objects')){
        if(searchParams.get('kind')==='eq.preferences')return json([]);
        const key=searchParams.get('object_key');
        return json(rows.filter(r=>!key||key==='eq.'+r.object_key));
      }
      if(pathname.endsWith(owner))return json({id:owner,email:'test@example.invalid'});
      if(pathname.endsWith('generate_link'))return json({hashed_token:'mock'});
      if(pathname.endsWith('verify'))return json({user:{id:owner}});
      if(pathname.endsWith('session'))return json({account:{profile:{userId:owner}}});
      if(pathname.endsWith('dictionary-stream')){
        if(!existsSync('before.json')) throw Error('missing backup');
        const {query}=JSON.parse(options.body);
        const updatedAt=new Date().toISOString();
        rows.find(r=>r.object_key===query).payload.dictionaryUpdatedAt=updatedAt;
        writeFileSync('rows',JSON.stringify(rows));
        appendFileSync('calls',query+' ');
        if(!existsSync('resuming'))writeFileSync('pause','');
        return json({type:'savedDictionary',snapshot:{normalizedQuery:query,updatedAt,result}});
      }
      throw Error(pathname);
    };`;
  try {
    writeFileSync(join(cwd,'mock.mjs'),mock);
    const run = (...args) => {
      const child = spawnSync(process.execPath,['--import','./mock.mjs',worker,...args],{cwd,encoding:'utf8',
        env:{DICTIONARY_JOB_OWNER:owner,SUPABASE_URL:'http://supabase-api:8000',SUPABASE_SERVICE_ROLE_KEY:'mock'}});
      assert.ok(child.stdout,child.stderr);
      return child.stdout.trim().split('\n').map(line=>JSON.parse(line)).at(-1);
    };
    const plan = run('plan',release);
    assert.equal(plan.queries,6);
    assert.throws(()=>readFileSync(join(cwd,'calls')));
    const args=['run',release,'6',plan.selection,'2026-01-01T00:00:00Z'];
    const first=run(...args);
    assert.ok(first.counts.updated>0 && first.counts.updated<6);
    rmSync(join(cwd,'pause'));
    writeFileSync(join(cwd,'resuming'),'');
    assert.equal(run(...args).counts.updated,6);
    assert.equal(readFileSync(join(cwd,'calls'),'utf8').trim().split(' ').length,6);
    assert.equal(JSON.parse(readFileSync(join(cwd,'before.json'))).vocabulary.length,6);
  } finally { rmSync(cwd,{recursive:true,force:true}); }
});
