-- ---------------------------------------------------------------------------
-- NOT-006: a completed checklist run has a score
-- ---------------------------------------------------------------------------
-- A run was pass or fail: one failed answer in forty read the same as forty.
-- An inspector, and a manager comparing shifts, want the share that passed.
--
-- The score is taken from the run's own copy of the questions
-- (items_at_the_time), so editing the form later does not rescore old runs.
-- An item may carry a "weight" in the form; without one it counts 1. Only
-- items that can fail are scored: yes/no, number and temperature. 0102
-- marks a text, choice, photo or signature answer passed just for being
-- given ("answering is passing"), which is right for closing a run and
-- wrong for a score: counting them would flatter every run.
-- No scored answers gives no score (null), never 0 % or 100 %.
--
-- Set by a trigger on completion rather than by rewriting
-- complete_checklist_run (AGENTS §2): the function sets status, the trigger
-- sees it change.
-- ---------------------------------------------------------------------------

alter table public.checklist_runs
  add column if not exists score_points numeric(10,2),
  add column if not exists score_out_of numeric(10,2),
  add column if not exists score_percent numeric(5,1);

create or replace function public.score_checklist_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'COMPLETED' and old.status is distinct from 'COMPLETED' then
    select sum(w) filter (where a.passed), sum(w)
      into new.score_points, new.score_out_of
      from public.checklist_answers a
      join lateral (
        select coalesce((i ->> 'weight')::numeric, 1) as w
          from jsonb_array_elements(new.items_at_the_time) i
         where i ->> 'key' = a.item_key
           and i ->> 'type' in ('yes_no', 'number', 'temperature')
         limit 1) item on true
     where a.run_id = new.id and a.passed is not null;
    new.score_points := coalesce(new.score_points, case when new.score_out_of is not null then 0 end);
    new.score_percent := case when coalesce(new.score_out_of, 0) > 0
                              then round(new.score_points / new.score_out_of * 100, 1) end;
  end if;
  return new;
end
$$;

create trigger checklist_runs_score
  before update of status on public.checklist_runs
  for each row execute function public.score_checklist_run();
