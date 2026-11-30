-- Two-step sign-in for the pastor and the PA only (owner's decision, 29 November 2026).
-- Group leaders and the welcome team no longer need the authenticator app, even if they set it up; the pastor and the PA
-- still do (they see prayer requests and care notes). Members who turned it on for themselves still need it.
-- Safe to run again. schema.sql has the same code.

begin;

-- The team roles that need the second step.
create or replace function care.second_step_roles() returns text[] language sql immutable as $$ select array['pastor', 'pa']::text[] $$;

-- True for a signed-in group leader or welcome team member: they don't need the second step.
create or replace function care.second_step_exempt() returns boolean language sql stable security definer set search_path = care, public as $$
  select coalesce((select s.role <> all (care.second_step_roles()) from care.me_any() s where s.id is not null), false)
$$;

grant execute on function care.second_step_roles(), care.second_step_exempt() to anon, authenticated;

-- The signed-in team member. The pastor and the PA once they have passed the second step (or while they could still come
-- in without it); leaders and the welcome team straight away. Every team check (my_role, has_area, my_group, the table
-- rules) goes through here.
create or replace function care.me() returns care.staff language sql stable security definer set search_path = care, public as $$
  select s.* from care.me_any() s
  where s.id is not null and (s.role <> all (care.second_step_roles()) or care.passed_second_step()
                              or (not care.has_second_step() and now() < care.second_step_from()))
$$;

-- A member who turned the second step on needs it too (leaders and the welcome team don't, even if they set it up).
create or replace function care.member_ok() returns boolean language sql stable as $$
  select care.passed_second_step() or not care.has_second_step() or care.second_step_exempt()
$$;

create or replace function care.whoami() returns jsonb language plpgsql security definer set search_path = care, public as $$
declare st care.staff := care.me(); anyone care.staff := care.me_any(); ph text := care.my_login_phone(); em text := care.my_login_email(); gs jsonb;
  two boolean := care.has_second_step();
begin
  -- signed in, but the second step is still to do: 'code' (type the app's code) or 'setup' (set the app up first)
  if (anyone.id is not null and st.id is null)
     or (auth.uid() is not null and two and not care.passed_second_step() and not care.second_step_exempt()) then
    return jsonb_build_object('kind', 'second_step', 'need', case when two then 'code' else 'setup' end,
                              'role', coalesce(anyone.role, 'member'), 'name', anyone.name);
  end if;
  if ph is null and em is null then return null; end if;
  if st.id is not null then
    update care.staff set joined_app_at = coalesce(joined_app_at, now()), last_app_at = now() where id = st.id;
    return jsonb_build_object('kind', 'staff', 'id', st.id, 'name', st.name, 'role', st.role, 'group_id', st.group_id, 'areas', to_jsonb(st.areas), 'email', st.email, 'phone', st.phone,
                              'second_step', case when st.role <> all (care.second_step_roles()) then 'not_needed' when two then 'on' else 'due' end,
                              'second_step_from', care.second_step_from());
  end if;
  update care.members set last_app_at = now()
   where (login_phone is not null and login_phone = ph) or (login_email is not null and login_email = em);
  select jsonb_agg(jsonb_build_object('member_id', m.id, 'group_id', m.group_id) order by m.joined_app_at), min(m.name)
    into gs from care.members m
   where (m.login_phone is not null and m.login_phone = ph) or (m.login_email is not null and m.login_email = em);
  if gs is null then return null; end if;
  return jsonb_build_object('kind', 'member', 'role', 'member', 'name',
    (select name from care.members where (login_phone = ph or login_email = em) order by joined_app_at limit 1), 'groups', gs,
    'second_step', case when two then 'on' else 'off' end);
end $$;

commit;
