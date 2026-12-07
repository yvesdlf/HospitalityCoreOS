-- ---------------------------------------------------------------------------
-- HAC-003: a reading outside its limit is a breach, whoever saves it
-- ---------------------------------------------------------------------------
-- 0084 made the staff portal's record_my_check work the breach out from the
-- form's own limits. The back office never got the same treatment: its insert
-- carried `breach` from the browser, so a screen that miscounted, or a client
-- that simply sent `breach: false`, could file a fridge at 9 °C as a clean
-- check. enforce_haccp_breach only asks "if you say it is a breach, did you
-- say what you did" — it never asked whether it was one.
--
-- So the limits are read here, on every insert and on every edit of the
-- values, and the database's answer wins over the client's in one direction
-- only: it can turn a breach on, never off. A person may still record a
-- breach the form does not measure (a door left open, a smell), which is why
-- `breach` is OR-ed rather than replaced.
--
-- Named so it sorts before haccp_records_enforce and haccp_records_raise_breach:
-- Postgres fires BEFORE triggers in name order, and both of those must see the
-- breach this decides.
-- ---------------------------------------------------------------------------

/*
 * What is out of limits on a filled-in form, one sentence per reading, in the
 * words an inspector reads. Same rule and wording as record_my_check (0084).
 */
create or replace function public.haccp_limit_problems(p_form uuid, p_values jsonb)
returns text[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  field jsonb;
  raw text;
  reading numeric;
  unit text;
  problems text[] := '{}';
begin
  for field in
    select f from public.haccp_forms h, jsonb_array_elements(coalesce(h.fields, '[]'::jsonb)) f
     where h.id = p_form
  loop
    continue when field ->> 'type' <> 'number';
    raw := btrim(coalesce(p_values ->> (field ->> 'label'), ''));
    continue when raw = '';   -- a blank is "not read", not zero
    begin
      reading := replace(raw, ',', '.')::numeric;
    exception when others then
      raise exception '% must be a number, not "%"', field ->> 'label', raw;
    end;
    unit := coalesce(' ' || nullif(field ->> 'unit', ''), '');
    if field ->> 'min' is not null and reading < (field ->> 'min')::numeric then
      problems := problems || format('%s read %s%s, below its limit of %s%s',
        field ->> 'label', reading, unit, field ->> 'min', unit);
    elsif field ->> 'max' is not null and reading > (field ->> 'max')::numeric then
      problems := problems || format('%s read %s%s, above its limit of %s%s',
        field ->> 'label', reading, unit, field ->> 'max', unit);
    end if;
  end loop;
  return problems;
end;
$$;

create or replace function public.decide_haccp_breach()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  problems text[] := public.haccp_limit_problems(new.form_id, new.values);
  found text := array_to_string(problems, '; ');
begin
  if coalesce(array_length(problems, 1), 0) = 0 then
    return new;
  end if;
  new.breach := true;
  -- Keep what the person wrote, but the reading the limits caught must be in it.
  if position(found in coalesce(new.breach_detail, '')) = 0 then
    new.breach_detail := found || coalesce('; ' || nullif(btrim(new.breach_detail), ''), '');
  end if;
  return new;
end;
$$;

create trigger haccp_records_decide_breach
  before insert or update of values, form_id, breach on public.haccp_records
  for each row execute function public.decide_haccp_breach();

revoke execute on function public.haccp_limit_problems(uuid, jsonb) from public, anon, authenticated;
-- Only the trigger calls it (as definer). Callers do not need it, and handing
-- it a form id from another venue would read that venue's limits back.
