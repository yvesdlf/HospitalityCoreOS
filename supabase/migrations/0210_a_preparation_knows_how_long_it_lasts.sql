-- ---------------------------------------------------------------------------
-- SRF-005: a preparation has its own shelf life, and says when it is nearly out
-- ---------------------------------------------------------------------------
-- Every preparation used to last the venue's one PREP_USE_BY_DAYS (0113): a
-- stock and a dressed salad got the same three days. sub_recipes now carries
-- shelf_life_days, and the label's use-by takes it before the venue default.
--
-- prep_shelf_life states each batch's position against that life:
--   EXPIRED   the use-by date has passed (1169/2011 Art 24: past a use-by,
--             food is deemed unsafe; it is not a quality judgement);
--   USE_SOON  75 % of the time between making it and the end of its use-by
--             day has gone;
--   FRESH     otherwise.
-- The life runs to the end of the use-by day, because a date on a label is
-- a whole day, and the label is what the kitchen reads.
--
-- prep_label is restated below with one change, the use_by line; the rest is
-- 0113's text. The view is the same shape, so nothing reading it moves.
-- ---------------------------------------------------------------------------

alter table public.sub_recipes
  add column if not exists shelf_life_days integer;
alter table public.sub_recipes
  drop constraint if exists sub_recipes_shelf_life_positive,
  add constraint sub_recipes_shelf_life_positive check (shelf_life_days is null or shelf_life_days > 0);

create or replace view prep_label
with (security_invoker = true) as
  select
    r.org_id,
    r.id                   as production_record_id,
    r.sub_recipe_id,
    s.name                 as item_name,
    r.batches,
    r.quantity_made,
    r.unit,
    (r.occurred_at at time zone 'UTC')::date as made_on,
    r.produced_by_email    as made_by,
    r.note,

    /*
     * The use-by. A prepared item's life is a venue policy and differs by
     * what it is, so it comes from `venue_parameters` rather than a constant
     * here, and the kind is USE_BY rather than BEST_BEFORE: 1169/2011 draws
     * the line at food that becomes unsafe rather than merely worse, and a
     * kitchen preparation is on the unsafe side of it.
     */
    ((r.occurred_at at time zone 'UTC')::date
      + coalesce(s.shelf_life_days, vp.value::int, 3)) as use_by,
    'USE_BY'::public.expiry_kind             as expiry_kind,

    /* Allergens from what was actually consumed, all the way down. */
    coalesce(a.allergens, array[]::text[])   as allergens,
    coalesce(a.needs_review, false)          as allergens_need_review,
    coalesce(a.unverified_products, array[]::text[]) as unverified_products
  from public.production_records_effective r
  join public.sub_recipes s on s.id = r.sub_recipe_id
  left join public.venue_parameters vp
    on vp.org_id = r.org_id and vp.code = 'PREP_USE_BY_DAYS'
  left join lateral (
    select
      array_agg(distinct al)       filter (where al is not null) as allergens,
      bool_or(p.allergens_need_review)                           as needs_review,
      array_agg(distinct p.name)   filter (where p.allergens_need_review) as unverified_products
      from public.production_usage_theoretical t
      join public.products p on p.id = t.product_id
      left join lateral unnest(p.allergens) as al on true
     where t.production_record_id = r.id
  ) a on true;

create or replace view public.prep_shelf_life
with (security_invoker = true) as
  with life as (
    select l.org_id,
           l.production_record_id,
           l.sub_recipe_id,
           l.item_name,
           l.quantity_made,
           l.unit,
           r.occurred_at as made_at,
           l.use_by,
           ((l.use_by + 1)::timestamp at time zone 'UTC') as expires_at
      from public.prep_label l
      join public.production_records r on r.id = l.production_record_id
  )
  select life.*,
         life.made_at + (life.expires_at - life.made_at) * 0.75 as use_soon_from,
         case
           when now() >= life.expires_at then 'EXPIRED'
           when now() >= life.made_at + (life.expires_at - life.made_at) * 0.75 then 'USE_SOON'
           else 'FRESH'
         end as state
    from life;

grant select on public.prep_label, public.prep_shelf_life to authenticated;
