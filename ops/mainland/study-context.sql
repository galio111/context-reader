\set ON_ERROR_STOP on
begin;
create or replace function public.study_context_questions(p_owner uuid)
returns table(question text,word text,sentence text,answer text,pos text)
language sql stable security invoker set search_path=pg_catalog,public as $$
 with examples as materialized (
  select coalesce(nullif(u.payload->'dictionaryResult'->>'lemma',''),u.payload->>'word') w,
   trim(e->>'exampleEnglish') s, sense->>'meaning' m, sense->>'partOfSpeech' part
  from public.study_cards c
  join public.user_data_objects u on u.user_id=c.user_id and u.object_key=c.entry_id
  cross join lateral jsonb_array_elements(u.payload->'dictionaryResult'->'senses') sense
  cross join lateral jsonb_array_elements(case when jsonb_typeof(sense->'additionalExamples')='array' then sense->'additionalExamples' else '[]'::jsonb end) e
  where c.user_id=p_owner and not c.suspended and (c.memory->>'reps')::int>0
   and u.kind='vocabulary' and u.deleted_at is null and u.payload->'dictionaryResult'->>'direction'='en_to_cn'
   and coalesce(u.payload->>'entryKind','')<>'sentence'
   and trim(e->>'exampleEnglish') not in ('',coalesce(u.payload->>'sourceSentence',''),coalesce(u.payload->>'exampleEnglish',''),coalesce(sense->>'exampleEnglish',''))
   and length(sense->>'meaning') between 1 and 60
 ), items as (
  select encode(sha256(convert_to(lower(s),'UTF8')),'hex') q,* from examples
 )
 select q,w,s,m,part from items where not exists(
   select 1 from public.study_checks t where t.owner_id=p_owner and t.kind='context' and t.question=q
 ) order by q limit 60
$$;
revoke all on function public.study_context_questions(uuid) from public,anon,authenticated;
grant execute on function public.study_context_questions(uuid) to service_role;
notify pgrst,'reload schema';
commit;
