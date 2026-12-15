-- In-app account deletion (December 2026). The Apple App Store and Google Play both require that people can delete their
-- account from inside the app.
--
-- A signed-in member deletes their own account with public.delete_my_account():
--   * their newsletter sign-up (matched by account, email or mobile number, since people often subscribed before
--     creating an account) is deleted;
--   * then the sign-in itself (auth.users). Their profile, live-service comments, sign-in identities, sessions and
--     authenticator go with it (on delete cascade). Announcements, Bible studies and content an admin published stay,
--     without their name (on delete set null). Phones that allowed notifications keep getting announcements, no longer
--     linked to anyone.
-- The app removes the profile photo first, through storage (files can only be removed through the storage API).
-- Church Care records (care.*) are kept by the group leaders and are not touched.

begin;

-- announcements.created_by had no "on delete" rule, so an admin who had published an announcement couldn't be deleted.
alter table public.announcements drop constraint if exists announcements_created_by_fkey;
alter table public.announcements add constraint announcements_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete set null;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_phone text;
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  select lower(u.email), nullif(u.phone, '') into v_email, v_phone from auth.users u where u.id = v_uid;
  delete from public.subscribers s
   where s.user_id = v_uid
      or (v_email is not null and s.email = v_email)
      or (v_phone is not null and s.phone = '+' || ltrim(v_phone, '+'));
  delete from auth.users u where u.id = v_uid;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;
