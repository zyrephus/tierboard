-- Switch internal Bradley-Terry MM solver arithmetic from arbitrary-precision
-- numeric to IEEE-754 double precision and eliminate per-iteration temp-table
-- UPDATE dead-tuple bloat by iterating on an in-memory double precision[]
-- strength vector over dense integer company indices.
--
-- Also runs ANALYZE on temp tables (tmp_p, tmp_pairs) after creation so the
-- planner has accurate statistics before entering the MM loop.

create or replace function public.recompute_rankings()
  returns void
  language plpgsql
  security definer
  set search_path to 'public'
  set statement_timeout to '300s'
as $$
declare
  v_iter      int := 0;
  v_max_delta double precision;
  v_n         int;
  v_p         double precision[];
  v_p_next    double precision[];
  v_w_wins    double precision[];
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
               0.05::double precision,
               power(
                 2.0::double precision,
                 -greatest(0.0::double precision, extract(epoch from (now() - created_at))::double precision / 86400.0::double precision) / 30.0::double precision
               )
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
      select coalesce(nullif(avg(w_raw), 0.0::double precision), 1.0::double precision) as mean_w
        from raw_dedup
    )
    select r.winner_id,
           r.loser_id,
           (r.w_raw / ws.mean_w)::double precision as w
      from raw_dedup r
      cross join weight_stats ws;

  -- Per-company dense index + raw deduped counts + weighted wins. p initialized to 1.
  drop table if exists tmp_p;
  create temp table tmp_p on commit drop as
    select row_number() over (order by id)::int as idx,
           id,
           1.0::double precision as p,
           0::int as games, 0::int as wins, 0::int as losses,
           0.0::double precision as w_wins
      from companies;
  create unique index on tmp_p (id);
  create unique index on tmp_p (idx);

  -- Deduped wins / losses (votes referencing since-deleted companies are dropped
  -- by the join to tmp_p, so they never inflate counts).
  update tmp_p t
     set wins   = w.c,
         w_wins = w.sw
    from (
      select winner_id as id, count(*) as c, sum(w)::double precision as sw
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
  -- directions using dense integer indices so the denominator sum is a simple
  -- group-by over idx_i with O(1) array lookups).
  -- Pairs referencing a since-deleted company are excluded.
  drop table if exists tmp_pairs;
  create temp table tmp_pairs on commit drop as
    select pi.idx as idx_i, pj.idx as idx_j, sum(x.w)::double precision as n
      from (
        select least(winner_id, loser_id) as id_i,
               greatest(winner_id, loser_id) as id_j,
               w
          from tmp_dedup
      ) x
      join tmp_p pi on pi.id = x.id_i
      join tmp_p pj on pj.id = x.id_j
     group by pi.idx, pj.idx;
  insert into tmp_pairs (idx_i, idx_j, n)
       select idx_j, idx_i, n from tmp_pairs;
  create index on tmp_pairs (idx_i);

  analyze tmp_p;
  analyze tmp_pairs;

  select count(*),
         array_agg(1.0::double precision order by idx),
         array_agg(w_wins order by idx)
    into v_n, v_p, v_w_wins
    from tmp_p;

  -- MM iteration with per-pass geometric-mean normalization.
  if v_n > 0 then
    loop
      v_iter := v_iter + 1;

      with denoms as (
        select pc.idx_i as idx,
               sum(pc.n / (v_p[pc.idx_i] + v_p[pc.idx_j])) as d
          from tmp_pairs pc
         group by pc.idx_i
      ),
      raw_next as (
        select i as idx,
               v_p[i] as p_old,
               (v_w_wins[i] + 0.5::double precision) /
                 (coalesce(dn.d, 0.0::double precision) + 1.0::double precision / (v_p[i] + 1.0::double precision)) as p_raw
          from generate_series(1, v_n) as i
          left join denoms dn on dn.idx = i
      ),
      gm as (
        select exp(avg(ln(p_raw))) as v_gm from raw_next
      ),
      norm_next as (
        select r.idx, r.p_old, r.p_raw / gm.v_gm as p_new
          from raw_next r cross join gm
      )
      select array_agg(p_new order by idx),
             max(abs(ln(p_new) - ln(p_old)))
        into v_p_next, v_max_delta
        from norm_next;

      v_p := v_p_next;
      exit when v_max_delta < 1e-4::double precision or v_iter >= 500;
    end loop;

    update tmp_p t
       set p = v_p[t.idx];
  end if;

  -- Publish in one bulk write. elo is the display Prestige Index; strength is the
  -- raw normalized p. index_se is the sample-size confidence proxy (k/sqrt(games)).
  update companies c
     set strength   = t.p::numeric,
         elo        = round((1500.0::double precision + 120.0::double precision * (ln(t.p) / ln(10.0::double precision)))::numeric),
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
