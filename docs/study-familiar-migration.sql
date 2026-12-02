-- Apply after study-sentence-identity.sql. Existing reviews and enrolled sentences retain their data.
begin;

alter table public.study_reviews drop constraint study_reviews_answer_check;
alter table public.study_reviews add constraint study_reviews_answer_check
 check (answer in ('forgot','unsure_wrong','unsure_right','remembered','familiar'));

-- Keep concurrency, idempotency, and eligibility checks in the installed RPCs.
-- Replace only the rating branch and abort the migration if a definition has drifted.
do $migration$
declare
 fn regprocedure;
 source text;
 good text := 'when ''remembered'' then 3';
 easy text := good || ' when ''familiar'' then 4';
begin
 foreach fn in array array[
   'public.study_review(uuid,uuid,text,bigint,uuid,text,integer,integer,jsonb,text,jsonb)'::regprocedure,
   'public.study_review_v3(uuid,uuid,text,bigint,uuid,text,integer,integer,jsonb,text,jsonb)'::regprocedure,
   'public.study_local_event_v1(uuid,jsonb,bigint,jsonb,jsonb,jsonb,text)'::regprocedure,
   'public.study_local_event_day_v4(uuid,jsonb,bigint,jsonb,jsonb,jsonb,text)'::regprocedure
 ] loop
   source := pg_get_functiondef(fn);
   if position(easy in source)>0 then continue; end if;
   if array_length(string_to_array(source,good),1)<>2 then
     raise exception 'Unexpected rating definition in %', fn;
   end if;
   execute replace(source,good,easy);
 end loop;
end $migration$;

create or replace function public.study_sentence_payload(k text, p jsonb) returns jsonb
language sql immutable strict set search_path=pg_catalog as $$
 select case when k ~ '^sentence-[a-f0-9]{64}$' and p->>'id'=k
   and p->>'word'=p->>'sourceSentence' and length(trim(p->>'sentenceTranslation'))>0
   and k='sentence-'||encode(sha256(convert_to(normalize(p->>'sourceSentence',NFC),'UTF8')),'hex')
   then jsonb_set(p||jsonb_build_object('entryKind','sentence','sentenceStudyEnabled',p->'sentenceStudyEnabled' is not distinct from 'true'::jsonb), '{anki}',
     coalesce(nullif(p->'anki','null'),'{}') || jsonb_build_object('cardMode','basic_cn_to_en','basicCue',p->>'sentenceTranslation'))
   else p end
$$;
create or replace function public.study_preserve_saved_sentence() returns trigger
language plpgsql set search_path=public as $$
begin
 if new.kind='vocabulary' and new.deleted_at is null and new.object_key like 'sentence-%' then
   if tg_op='UPDATE' and old.deleted_at is null and old.payload->>'entryKind'='sentence' then
     -- The key identifies immutable original text. A legacy summary is not a deletion.
     new.payload:=old.payload||coalesce(nullif(new.payload,'null'),'{}')||jsonb_build_object(
       'sentenceStudyEnabled',old.payload->'sentenceStudyEnabled' is not distinct from 'true'::jsonb,
       'id',old.object_key,'word',old.payload->>'word','sourceSentence',old.payload->>'sourceSentence',
       'createdAt',old.payload->>'createdAt','sentenceTranslation',case when length(trim(new.payload->>'sentenceTranslation'))>0
         then new.payload->>'sentenceTranslation' else old.payload->>'sentenceTranslation' end);
   else
     new.payload:=new.payload||jsonb_build_object('sentenceStudyEnabled',false);
   end if;
   new.payload:=study_sentence_payload(new.object_key,new.payload);
 end if;
 return new;
end $$;
commit;
