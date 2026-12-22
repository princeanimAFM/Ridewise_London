-- Protections for live-service comments (December 2026). Apple requires them wherever people can post for others to see
-- (App Review Guideline 1.2). Safe to re-run. Apply before releasing an app version that has the Report menu.
--
--   * A comment with an offensive word is refused, with a friendly message (every app version, old and new).
--   * Anyone signed in can report a comment. Three different people reporting it hides it until the ministry team looks.
--   * Anyone signed in can block a person: they stop seeing that person's comments, and the team is told.
--   * The ministry team sees what was reported and why (never who reported it), hides or keeps the comment, and can stop
--     someone commenting.
--
-- Prayer requests are private between the sender and the ministry team, so none of this touches them: someone who has
-- been stopped from commenting can still ask for prayer.

begin;

-- ---------------------------------------------------------------------------
-- 1. Offensive words
-- ---------------------------------------------------------------------------
-- Each row is a pattern that has to start at the beginning of a word. Words that appear in the Bible (ass, hell, damned,
-- whore, bastard, cock, piss, Shittim) and words people use in a testimony are left out on purpose.
-- To add a word: insert into private.comment_filter (pattern) values ('word\M');
create table if not exists private.comment_filter (pattern text primary key);
alter table private.comment_filter enable row level security;
revoke all on private.comment_filter from public, anon, authenticated;

insert into private.comment_filter (pattern) values
  ('f[u*v]*ck\w*'), ('mother\s*f[u*v]*ck\w*'), ('fuk(?:er|ing|in)?\M'),
  ('(?:bull|horse)?sh[i*]t(?:s|ty|ting|heads?|holes?)?\M'),
  ('b[i*]tch(?:es|y|ing)?\M'), ('c[u*]nts?\M'), ('puss(?:y|ies)\M'),
  ('(?:dick|cock)(?:heads?|suckers?)\M'), ('a(?:ss|rse)\s?holes?\M'),
  ('wank(?:ers?|ing)?\M'), ('slut(?:s|ty)?\M'),
  ('nigg(?:a|er)[sz]?\M'), ('faggots?\M'), ('kaffirs?\M'), ('kikes?\M'), ('pakis?\M'), ('trann(?:y|ies)\M'),
  ('retard(?:s|ed)?\M'),
  ('(?:blow|hand)\s?jobs?\M'), ('dildos?\M'), ('boobs?\M'), ('nudes\M'), ('horny\M'), ('pornhub\M'),
  ('kwas[ei]a\M'), ('(?:o|wo)?gyimii?\M')
on conflict do nothing;

create or replace function private.is_offensive(p_text text) returns boolean
language plpgsql stable set search_path = '' as $$
declare
  v_pattern text := (select '\m(?:' || string_agg(f.pattern, '|') || ')' from private.comment_filter f);
  -- see through the usual disguises: "fuuuck", "f u c k" and "sh1t"
  v_text text := regexp_replace(lower(coalesce(p_text, '')), '(.)\1{2,}', '\1', 'g');
  v_joined text := regexp_replace(v_text, '\m(\w)\W+(?=\w\M)', '\1', 'g');
begin
  if v_pattern is null then return false; end if;
  return v_text ~ v_pattern or v_joined ~ v_pattern or translate(v_joined, '013457@$!', 'oieastasi') ~ v_pattern;
end $$;
revoke all on function private.is_offensive(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reports, blocks, and people the team has stopped from commenting
-- ---------------------------------------------------------------------------
create table if not exists public.live_reports (
  message_id bigint not null references public.live_messages (id) on delete cascade,
  reporter uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('rude', 'sexual', 'scam', 'other', 'blocked')),
  closed boolean not null default false,  -- the team has looked at it
  created_at timestamptz not null default now(),
  primary key (message_id, reporter)
);
create index if not exists live_reports_reporter_recent on public.live_reports (reporter, created_at desc);

create table if not exists public.live_blocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  blocked uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked)
);

create table if not exists public.live_bans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  banned_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.live_reports enable row level security;
alter table public.live_blocks enable row level security;
alter table public.live_bans enable row level security;

drop policy if exists "live_reports: read own" on public.live_reports;
create policy "live_reports: read own" on public.live_reports for select using (reporter = auth.uid());
drop policy if exists "live_blocks: read own" on public.live_blocks;
create policy "live_blocks: read own" on public.live_blocks for select using (user_id = auth.uid());
drop policy if exists "live_blocks: remove own" on public.live_blocks;
create policy "live_blocks: remove own" on public.live_blocks for delete using (user_id = auth.uid());
drop policy if exists "live_bans: admin read" on public.live_bans;
create policy "live_bans: admin read" on public.live_bans for select using (public.is_admin());

-- everything else goes through the functions below
revoke all on public.live_reports, public.live_blocks, public.live_bans from anon, authenticated;
grant select on public.live_reports, public.live_bans to authenticated;
grant select, delete on public.live_blocks to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Posting: the check on every new comment
-- ---------------------------------------------------------------------------
create or replace function public.live_message_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.name := coalesce(nullif(left(btrim((select first_name from profiles where id = auth.uid())), 40), ''), 'Member');
  new.is_team := public.is_admin();
  new.body := btrim(new.body);
  new.hidden := false;
  new.created_at := now();
  if new.kind = 'comment' then
    if exists (select 1 from live_bans b where b.user_id = new.user_id) then
      raise exception 'You can''t comment on live services at the moment. You can still send a prayer request. If you think this is a mistake, please contact the church.';
    end if;
    if private.is_offensive(new.body) then
      raise exception 'Please reword your comment. It has a word we don''t allow here.';
    end if;
    if private.is_offensive(new.name) then new.name := 'Member'; end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 4. For everyone signed in: report a comment, block the person who wrote it
-- ---------------------------------------------------------------------------
create or replace function public.report_live_comment(p_message bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  m public.live_messages;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  if p_reason is null or p_reason not in ('rude', 'sexual', 'scam', 'other') then raise exception 'Please choose a reason.'; end if;
  select * into m from public.live_messages where id = p_message and kind = 'comment';
  if m.id is null then raise exception 'That comment is no longer there.'; end if;
  if m.user_id = v_uid then raise exception 'That is your own comment.'; end if;
  if (select count(*) from public.live_reports r where r.reporter = v_uid and r.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You''ve sent a lot of reports in the last hour. The ministry team has them. Please try again later.';
  end if;
  insert into public.live_reports (message_id, reporter, reason) values (m.id, v_uid, p_reason)
  on conflict (message_id, reporter) do update set reason = excluded.reason
    where public.live_reports.reason = 'blocked';  -- they blocked the person first
  -- three different people: hidden until the team looks, unless the team wrote it or has already decided
  if not m.is_team and not m.hidden
     and (select count(*) from public.live_reports r where r.message_id = m.id and r.reason <> 'blocked') >= 3
     and not exists (select 1 from public.live_reports r where r.message_id = m.id and r.closed) then
    update public.live_messages set hidden = true where id = m.id;
  end if;
end $$;

create or replace function public.block_live_author(p_message bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  m public.live_messages;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  select * into m from public.live_messages where id = p_message and kind = 'comment';
  if m.id is null then raise exception 'That comment is no longer there.'; end if;
  if m.user_id = v_uid then raise exception 'That is your own comment.'; end if;
  insert into public.live_blocks (user_id, blocked, name) values (v_uid, m.user_id, m.name) on conflict do nothing;
  -- so the team hears about it too
  insert into public.live_reports (message_id, reporter, reason) values (m.id, v_uid, 'blocked') on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------------
-- 5. For the ministry team (after two-step sign-in, like every admin power)
-- ---------------------------------------------------------------------------
create or replace function private.require_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Open the Owner Dashboard and type the code from your authenticator app first, then try again.';
  end if;
end $$;
revoke all on function private.require_admin() from public, anon, authenticated;

-- Hide a comment from everyone, or keep it (shows it again). Either way its reports are dealt with.
create or replace function public.moderate_live_comment(p_message bigint, p_hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.live_messages set hidden = coalesce(p_hide, true) where id = p_message and kind = 'comment';
  if not found then raise exception 'That comment is no longer there.'; end if;
  update public.live_reports set closed = true where message_id = p_message;
end $$;

-- Stop the person who wrote this comment from commenting, and hide what they have posted.
create or replace function public.stop_live_commenter(p_message bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.live_messages;
begin
  perform private.require_admin();
  select * into m from public.live_messages where id = p_message and kind = 'comment';
  if m.id is null then raise exception 'That comment is no longer there.'; end if;
  if m.user_id = auth.uid() then raise exception 'That is your own comment.'; end if;
  if exists (select 1 from public.profiles p where p.id = m.user_id and p.is_admin) then
    raise exception 'That person is on the ministry team.';
  end if;
  insert into public.live_bans (user_id, name, banned_by) values (m.user_id, m.name, auth.uid()) on conflict (user_id) do nothing;
  update public.live_messages set hidden = true where user_id = m.user_id and kind = 'comment' and not hidden;
  update public.live_reports r set closed = true from public.live_messages x where x.id = r.message_id and x.user_id = m.user_id;
end $$;

create or replace function public.allow_live_commenter(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.live_bans where user_id = p_user;
end $$;

-- Reported comments, those still to check first. Shows how many people and why, never who.
create or replace function public.reported_live_comments()
returns table (id bigint, user_id uuid, name text, is_team boolean, body text, created_at timestamptz, service text,
               hidden boolean, waiting boolean, reports int, blocks int, reasons text[], stopped boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select m.id, m.user_id, m.name, m.is_team, m.body, m.created_at, s.title, m.hidden, x.waiting, x.reports, x.blocks, x.reasons,
           exists (select 1 from public.live_bans b where b.user_id = m.user_id)
    from (select r.message_id, bool_or(not r.closed) as waiting,
                 (count(*) filter (where r.reason <> 'blocked'))::int as reports,
                 (count(*) filter (where r.reason = 'blocked'))::int as blocks,
                 coalesce(array_agg(distinct r.reason) filter (where r.reason <> 'blocked'), '{}') as reasons,
                 max(r.created_at) as latest
          from public.live_reports r group by r.message_id) x
    join public.live_messages m on m.id = x.message_id
    join public.live_sessions s on s.id = m.session_id
    order by x.waiting desc, x.latest desc limit 200;
end $$;

revoke all on function public.report_live_comment(bigint, text), public.block_live_author(bigint),
  public.moderate_live_comment(bigint, boolean), public.stop_live_commenter(bigint), public.allow_live_commenter(uuid),
  public.reported_live_comments() from public, anon;
grant execute on function public.report_live_comment(bigint, text), public.block_live_author(bigint),
  public.moderate_live_comment(bigint, boolean), public.stop_live_commenter(bigint), public.allow_live_commenter(uuid),
  public.reported_live_comments() to authenticated;

commit;
