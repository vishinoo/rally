-- Shared helpers for pgTAP tests (loaded first; each test file runs in its own transaction).
create extension if not exists pgtap with schema extensions;

create or replace function public._t_user(p_email text, p_username text) returns uuid
language plpgsql as $$
declare uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email,
          jsonb_build_object('username', p_username), now(), now());
  return uid;
end $$;

-- Act as a signed-in user (role + JWT claims) for the rest of the transaction.
create or replace function public._t_as(p_user uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function public._t_reset() returns void
language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;

select plan(1);
select pass('test helpers installed');
select * from finish();
