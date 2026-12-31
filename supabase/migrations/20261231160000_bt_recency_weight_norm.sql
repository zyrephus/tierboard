-- Normalize 30-day recency-decay weights by their mean so total effective vote
-- mass equals the deduped vote count.
--
-- Before: raw recency weights w_raw = greatest(0.05, power(2, -age_days / 30.0))
-- reduced total weighted vote mass per company while the Bayesian prior
-- (+0.5 virtual win / +1.0 game vs average 1.0) stayed at full strength,
-- pulling Aura scores toward 1500.
--
-- After: each deduped vote's weight is normalized by the mean raw weight across
-- all deduped votes (w = w_raw / avg(w_raw)), preserving exact 30-day recency
-- ratios while keeping prior regularization strength calibrated to vote count.

create or replace function public.recompute_rankings()
  returns void
  language plpgsql
  security definer
  set search_path to 'public'
  set statement_timeout to '300s'
as $$
declare
  v_iter      int := 0;
  v_max_delta numeric;
  v_gm        numeric;
begin
  -- Deduped vote set: at most one vote per (session, unordered pair, 12h window).
  -- Null sessions can't be deduped, so coalesce to the vote id keeps each distinct.
  -- Weight each deduped vote by age (30-day half-life, 0.05 floor) and normalize
  -- by the mean raw weight so total effective vote mass equals deduped vote count.
  drop table if exists tmp_dedup;
  create temp table tmp_dedup on commit drop as
    with raw_dedup as (
      select winner_id,
             loser_id,
             greatest(
               0.05::numeric,
               power(
                 2.0::double precision,
                 -greatest(0.0, extract(epoch from (now() - created_at))::double precision / 86400.0) / 30.0
               )::numeric
             ) as w_raw
        from (
          select distinct on (
                   coalesce(session_id, id::text),
                   least(winner_id, loser_id), greatest(winner_id, loser_id),
                   floor(extract(epoch from created_at) / 43200)
                 )
                 winner_id, loser_id, created_at
            from votes
           order by coalesce(session_id, id::text),
                    least(winner_id, loser_id), greatest(winner_id, loser_id),
                    floor(extract(epoch from created_at) / 43200),
                    created_at
        ) d
    ),
    weight_stats as (
      select coalesce(nullif(avg(w_raw), 0), 1.0::numeric) as mean_w
        from raw_dedup
    )
    select r.winner_id,
           r.loser_id,
           r.w_raw / ws.mean_w as w
      from raw_dedup r
      cross join weight_stats ws;

  -- Per-company strength + raw deduped counts + weighted wins. p initialized to 1.
  drop table if exists tmp_p;
  create temp table tmp_p on commit drop as
    select id, 1.0::numeric as p, 1.0::numeric as p_old,
           0::int as games, 0::int as wins, 0::int as losses,
           0.0::numeric as w_wins
      from companies;
  create unique index on tmp_p (id);

  -- Deduped wins / losses (votes referencing since-deleted companies are dropped
  -- by the join to tmp_p, so they never inflate counts).
  update tmp_p t
     set wins   = w.c,
         w_wins = w.sw
    from (
      select winner_id as id, count(*) as c, sum(w) as sw
        from tmp_dedup
       group by winner_id
    ) w
   where w.id = t.id;
  update tmp_p t
     set losses = l.c
    from (
      select loser_id as id, count(*) as c
        from tmp_dedup
       group by loser_id
    ) l
   where l.id = t.id;
  update tmp_p set games = wins + losses;

  -- Symmetric weighted pair totals n_ij (each unordered pair stored both
  -- directions so the denominator sum is a simple group-by over id_i).
  -- Pairs referencing a since-deleted company are excluded.
  drop table if exists tmp_pairs;
  create temp table tmp_pairs on commit drop as
    select id_i, id_j, sum(w) as n
      from (
        select least(winner_id, loser_id) as id_i,
               greatest(winner_id, loser_id) as id_j,
               w
          from tmp_dedup
      ) x
     where id_i in (select id from tmp_p)
       and id_j in (select id from tmp_p)
     group by id_i, id_j;
  insert into tmp_pairs (id_i, id_j, n)
       select id_j, id_i, n from tmp_pairs;
  create index on tmp_pairs (id_i);

  -- MM iteration with per-pass geometric-mean normalization.
  loop
    v_iter := v_iter + 1;
    update tmp_p set p_old = tmp_p.p;

    update tmp_p t
       set p = (t.w_wins + 0.5) / (
                 coalesce((
                   select sum(pc.n / (t.p_old + o.p_old))
                     from tmp_pairs pc
                     join tmp_p o on o.id = pc.id_j
                    where pc.id_i = t.id
                 ), 0)
                 + 1.0 / (t.p_old + 1.0)
               );

    -- Normalize so geomean(p) = 1. Mandatory, inside the loop.
    select exp(avg(ln(tmp_p.p))) into v_gm from tmp_p;
    update tmp_p set p = tmp_p.p / v_gm;

    select max(abs(ln(tmp_p.p) - ln(tmp_p.p_old))) into v_max_delta from tmp_p;
    exit when v_max_delta < 1e-4 or v_iter >= 500;
  end loop;

  -- Publish in one bulk write. elo is the display Prestige Index; strength is the
  -- raw normalized p. index_se is the sample-size confidence proxy (k/sqrt(games)).
  update companies c
     set strength   = t.p,
         elo        = round(1500 + 120 * log(10, t.p)),
         games      = t.games,
         index_se   = 400 / sqrt(greatest(t.games, 1)),
         votes      = t.games,
         wins       = t.wins,
         losses     = t.losses,
         updated_at = now()
    from tmp_p t
   where t.id = c.id;

  -- Recompute ranks (rank_prev keeps the prior rank for trend arrows).
  with ranked as (
    select id, row_number() over (order by elo desc) as rk from companies
  )
  update companies c
     set rank_prev = c.rank, rank = ranked.rk
    from ranked
   where ranked.id = c.id;

  -- Snapshot the official series (raw strength + display index) + 24h trend.
  insert into elo_snapshots (company_id, t, elo, votes, strength)
       select id, now(), elo, votes, strength from companies
  on conflict (company_id, t) do update
    set elo = excluded.elo, votes = excluded.votes, strength = excluded.strength;

  perform public.recompute_delta_24h();
end;
$$;
