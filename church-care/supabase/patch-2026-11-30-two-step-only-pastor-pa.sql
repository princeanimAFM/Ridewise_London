-- Two-step sign-in for the pastor and the PA only, for everyone (owner's decision, 30 November 2026).
-- The 29 November patch stopped asking group leaders and the welcome team, but members and accounts not on the team that
-- have an authenticator were still asked for its code. The AFM HUB app shares these accounts and its admins have the
-- HUB's authenticator, so a HUB admin opening Church Care was asked for a code. Now only the pastor and the PA are asked.
-- Safe to run again. schema.sql has the same code.

begin;

-- True for everyone except the pastor and the PA: they are the only ones asked for the second step.
create or replace function care.second_step_exempt() returns boolean language sql stable security definer set search_path = care, public as $$
  select not coalesce((select s.role = any (care.second_step_roles()) from care.me_any() s where s.id is not null), false)
$$;

grant execute on function care.second_step_exempt() to anon, authenticated;

commit;
