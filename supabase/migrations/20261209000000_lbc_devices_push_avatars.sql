-- La Banca En Casa — segunda entrega:
--   · dispositivos de niños vinculados con código (sin cuenta de padres y sin permisos de padres)
--   · foto como avatar
--   · avisos push a los padres

alter table public.lbc_invites add column role text not null default 'parent' check (role in ('parent','device'));
alter table public.lbc_members add constraint lbc_members_role_chk check (role in ('parent','device'));
alter table public.lbc_members add column created_at timestamptz not null default now();
alter table public.lbc_kids add column avatar_path text;

-- ───────────────────────── Padres y dispositivos ─────────────────────────

create function public.lbc_is_parent(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lbc_members where family_id = fid and user_id = auth.uid() and role = 'parent');
$$;

create function public.lbc_require_parent(fid uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if fid is null or not lbc_is_parent(fid) then raise exception 'not_parent'; end if;
end $$;

-- Un dispositivo vinculado puede leer, marcar tareas y mover dinero entre las cuentas de un niño.
-- Todo lo demás (configurar, ingresar, aprobar, códigos) pasa a ser solo de padres.
drop policy lbc_families_upd on public.lbc_families;
create policy lbc_families_upd on public.lbc_families for update to authenticated using (lbc_is_parent(id)) with check (lbc_is_parent(id));

do $$
declare t text;
begin
  foreach t in array array['lbc_homes','lbc_day_parts','lbc_kids','lbc_accounts','lbc_allowance_rules','lbc_chores','lbc_pauses'] loop
    execute format('drop policy %I on public.%I', t || '_all', t);
    execute format('create policy %I on public.%I for select to authenticated using (lbc_is_member(family_id))', t || '_sel', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (lbc_is_parent(family_id))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (lbc_is_parent(family_id)) with check (lbc_is_parent(family_id))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (lbc_is_parent(family_id))', t || '_del', t);
  end loop;
end $$;

drop policy lbc_chore_kids_all on public.lbc_chore_kids;
create policy lbc_chore_kids_sel on public.lbc_chore_kids for select to authenticated
  using (exists (select 1 from public.lbc_chores c where c.id = chore_id and lbc_is_member(c.family_id)));
create policy lbc_chore_kids_ins on public.lbc_chore_kids for insert to authenticated
  with check (exists (select 1 from public.lbc_chores c where c.id = chore_id and lbc_is_parent(c.family_id))
              and exists (select 1 from public.lbc_kids k where k.id = kid_id and lbc_is_parent(k.family_id)));
create policy lbc_chore_kids_del on public.lbc_chore_kids for delete to authenticated
  using (exists (select 1 from public.lbc_chores c where c.id = chore_id and lbc_is_parent(c.family_id)));

-- Las funciones de padres ya existentes cambian su comprobación de «miembro» por «padre».
-- Se reescriben a partir de su definición actual para no duplicar aquí sus cuerpos.
do $$
declare f text; def text;
begin
  foreach f in array array['lbc_add_money','lbc_review_allowance','lbc_review_completion','lbc_add_kid',
                           'lbc_set_parent_pin','lbc_set_kid_pin'] loop
    select pg_get_functiondef(p.oid) into strict def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = f;
    if position('lbc_require_member(' in def) = 0 then raise exception 'no se pudo adaptar %', f; end if;
    execute replace(def, 'lbc_require_member(', 'lbc_require_parent(');
  end loop;
end $$;

drop function public.lbc_create_invite(uuid);
create function public.lbc_create_invite(fid uuid, p_role text default 'parent') returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  perform lbc_require_parent(fid);
  if p_role not in ('parent','device') then raise exception 'bad_role'; end if;
  delete from lbc_invites where (family_id = fid and role = p_role) or expires_at < now();
  loop
    c := lpad((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
    exit when not exists (select 1 from lbc_invites where code = c);
  end loop;
  insert into lbc_invites (code, family_id, expires_at, role) values (c, fid, now() + interval '30 minutes', p_role);
  return c;
end $$;

create or replace function public.lbc_join_family(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid; r text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_sleep(0.5); -- frena los intentos a ciegas
  delete from lbc_invites where code = p_code and expires_at > now() returning family_id, role into fid, r;
  if fid is null then raise exception 'bad_code'; end if;
  insert into lbc_members (family_id, user_id, role) values (fid, auth.uid(), r) on conflict do nothing;
  return fid;
end $$;

create function public.lbc_remove_device(fid uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform lbc_require_parent(fid);
  delete from lbc_members where family_id = fid and user_id = p_user and role = 'device';
end $$;

-- ───────────────────────── Avisos push a los padres ─────────────────────────

create table public.lbc_push_subs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  lang text not null default 'es',
  created_at timestamptz not null default now()
);
alter table public.lbc_push_subs enable row level security;
create policy lbc_push_subs_all on public.lbc_push_subs for all to authenticated
  using (user_id = auth.uid() and lbc_is_parent(family_id)) with check (user_id = auth.uid() and lbc_is_parent(family_id));
revoke all on public.lbc_push_subs from anon, public;
grant select, insert, update, delete on public.lbc_push_subs to authenticated;

-- Dónde está la función que envía los avisos y su secreto (lo rellenan los padres una vez; ver README).
create table public.lbc_config (key text primary key, value text not null);
alter table public.lbc_config enable row level security;
revoke all on public.lbc_config from anon, authenticated, public;

create function public.lbc_notify_parents() returns trigger
language plpgsql security definer set search_path = public as $$
declare url text; secret text;
begin
  select value into url from lbc_config where key = 'push_url';
  select value into secret from lbc_config where key = 'push_secret';
  if url is null or secret is null then return new; end if;
  perform net.http_post(
    url := url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-lbc-secret', secret),
    body := jsonb_build_object('family_id', new.family_id, 'kind', tg_argv[0], 'kid_id', new.kid_id,
                               'chore_id', case when tg_argv[0] = 'chore' then to_jsonb(new) ->> 'chore_id' end));
  return new;
exception when others then
  return new; -- un aviso que falla nunca debe impedir marcar una tarea ni generar una paga
end $$;

create trigger lbc_completions_notify after insert or update of status on public.lbc_completions
  for each row when (new.status = 'done') execute function public.lbc_notify_parents('chore');
create trigger lbc_payments_notify after insert on public.lbc_allowance_payments
  for each row when (new.status = 'pending') execute function public.lbc_notify_parents('allowance');

do $$ begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net no disponible (%): sin avisos push', sqlerrm;
end $$;

-- ───────────────────────── Permisos de lo nuevo ─────────────────────────

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in ('lbc_is_parent','lbc_require_parent','lbc_create_invite','lbc_remove_device','lbc_notify_parents') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('lbc_is_parent','lbc_create_invite','lbc_remove_device') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.lbc_members;
  end if;
end $$;
