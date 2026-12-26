-- Apply after the v7 scheduler, media-accuracy and study-forms definitions.
-- Only the initial cutover's midnight session was assigned to the next learning day.
\set ON_ERROR_STOP on
begin;
lock table public.study_form_items in share row exclusive mode;
update public.study_form_items i set day=date '2026-12-26'
where day=date '2026-12-27'
 and (public.study_learning_day_v7(answered_at)=date '2026-12-26'
      or (answered_at is null and public.study_learning_day_v7(now())=date '2026-12-26'))
 and not exists(select 1 from public.study_form_items old
    where old.owner_id=i.owner_id and old.day=date '2026-12-26' and old.kind=i.kind);
commit;
