-- V2.1.0. Install in the current WordFlow project, after its existing snapshot schema.
-- Read models are maintained atomically by the original snapshot write transaction.
begin;
do $$ begin
 if to_regclass('public.wordflow_snapshots') is null then raise exception 'Missing V2 wordflow_snapshots. Stop and check the selected project.'; end if;
 if not (select relrowsecurity from pg_class where oid='public.wordflow_snapshots'::regclass) then raise exception 'Check original snapshot RLS before upgrade'; end if;
end $$;
create table if not exists public.wm21_profiles(
 user_id uuid primary key references auth.users on delete cascade, nickname text, accent text default 'us', theme text default 'system', daily_goal int default 10, updated_at timestamptz default now());
create table if not exists public.wm21_word_progress(
 user_id uuid references auth.users on delete cascade, id text, word text not null, ease real default 2.5, interval_days int default 0, due_at timestamptz not null, reps int default 0, lapses int default 0, mastery int default 0, state_json jsonb default '{}', updated_at timestamptz default now(),primary key(user_id,id));
create index if not exists wm21_due on public.wm21_word_progress(user_id,due_at);
create table if not exists public.wm21_practice_logs(
 user_id uuid references auth.users on delete cascade,id text,kind text check(kind in ('spell','review','speak','note')),word text,score real check(score between 0 and 1),created_at timestamptz not null,details jsonb,primary key(user_id,id));
create index if not exists wm21_time on public.wm21_practice_logs(user_id,created_at desc);
create table if not exists public.wm21_notes(user_id uuid references auth.users on delete cascade,id text,body text,created_at timestamptz,updated_at timestamptz,primary key(user_id,id));
create table if not exists public.wm21_word_of_the_day(day date primary key,word text not null,meaning text not null);
alter table public.wm21_word_of_the_day enable row level security;
revoke all on public.wm21_word_of_the_day from public,anon,authenticated;
grant select on public.wm21_word_of_the_day to anon,authenticated;
drop policy if exists daily_read on public.wm21_word_of_the_day;
create policy daily_read on public.wm21_word_of_the_day for select to anon,authenticated using(true);
do $$ declare t text; begin
 foreach t in array array['wm21_profiles','wm21_word_progress','wm21_practice_logs','wm21_notes'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('drop policy if exists own_rows on public.%I',t);
  execute format('create policy own_rows on public.%I for select to authenticated using ((select auth.uid())=user_id)',t);
 end loop;
end $$;
-- The table owner runs this private function. No client may supply the owner or call it directly.
create or replace function public.wm21_project(u uuid,d jsonb) returns void language plpgsql security definer set search_path='' as $$
declare p jsonb:=coalesce(d->'wordmoments-preferences-v1','{}'); items jsonb:=coalesce(d->'wordmoments-study-v1','{}');
begin
 insert into public.wm21_profiles as old values(u,d->>'wordmoments-profile',case when d->>'wordmoments-accent'='en-GB' then 'uk' else 'us' end,coalesce(p->>'theme','system'),coalesce((d->>'wordmoments-daily-goal')::int,10),now())
 on conflict(user_id) do update set nickname=excluded.nickname,accent=excluded.accent,theme=excluded.theme,daily_goal=excluded.daily_goal,updated_at=excluded.updated_at;
 delete from public.wm21_word_progress where user_id=u and not (items ? id);
 insert into public.wm21_word_progress as old
 select u,k,v->>'word',coalesce((v->>'ease')::real,2.5),coalesce((v->>'intervalDays')::int,0),to_timestamp((v->>'nextReviewAt')::double precision/1000),coalesce((v->>'reps')::int,(v->>'streak')::int,0),coalesce((v->>'lapses')::int,0),coalesce((v->>'masteryLevel')::int,case when v->>'mastery'='mastered' then 5 else 0 end),v,coalesce(to_timestamp((v->>'updatedAt')::double precision/1000),now()) from jsonb_each(items) as x(k,v)
 on conflict(user_id,id) do update set word=excluded.word,ease=excluded.ease,interval_days=excluded.interval_days,due_at=excluded.due_at,reps=excluded.reps,lapses=excluded.lapses,mastery=excluded.mastery,state_json=excluded.state_json,updated_at=excluded.updated_at where old.state_json is distinct from excluded.state_json;
 insert into public.wm21_practice_logs as old
 select u,v->>'id',v->>'kind',v->>'word',(v->>'score')::real,to_timestamp((v->>'createdAt')::double precision/1000),v from jsonb_array_elements(coalesce(p->'logs','[]')) as t(v)
 on conflict(user_id,id) do update set kind=excluded.kind,word=excluded.word,score=excluded.score,created_at=excluded.created_at,details=excluded.details where excluded.created_at>old.created_at;
 delete from public.wm21_notes where user_id=u and id not in (select v->>'id' from jsonb_array_elements(d->'wordmoments-notes') as t(v));
 insert into public.wm21_notes as old select u,v->>'id',v->>'text',to_timestamp((v->>'createdAt')::double precision/1000),to_timestamp((v->>'updatedAt')::double precision/1000) from jsonb_array_elements(d->'wordmoments-notes') as t(v)
 on conflict(user_id,id) do update set body=excluded.body,updated_at=excluded.updated_at where old.body is distinct from excluded.body or old.updated_at is distinct from excluded.updated_at;
end $$;
revoke all on function public.wm21_project(uuid,jsonb) from public,anon,authenticated;
create or replace function public.wm21_sync() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  delete from public.wm21_practice_logs where user_id=old.user_id;
  delete from public.wm21_word_progress where user_id=old.user_id;
  delete from public.wm21_profiles where user_id=old.user_id;
  delete from public.wm21_notes where user_id=old.user_id;
 else perform public.wm21_project(new.user_id,new.data); end if;
 return null;
end $$;
revoke all on function public.wm21_sync() from public,anon,authenticated;
drop trigger if exists wm21_after_write on public.wordflow_snapshots;
create trigger wm21_after_write after insert or update of data or delete on public.wordflow_snapshots for each row execute function public.wm21_sync();
do $$ declare r record;begin for r in select user_id,data from public.wordflow_snapshots loop perform public.wm21_project(r.user_id,r.data);end loop;end $$;
commit;
