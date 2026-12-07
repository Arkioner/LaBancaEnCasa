-- La Banca En Casa — esquema completo.
-- Todo lleva el prefijo lbc_ para convivir con otras apps en el mismo proyecto de Supabase.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────── Tablas ─────────────────────────

create table public.lbc_families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default '€',
  timezone text not null default 'Europe/Madrid',
  chores_need_approval boolean not null default true,
  has_pin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.lbc_family_secrets (
  family_id uuid primary key references public.lbc_families on delete cascade,
  parent_pin_hash text
);

create table public.lbc_members (
  family_id uuid not null references public.lbc_families on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null default 'parent',
  primary key (family_id, user_id)
);

create table public.lbc_invites (
  code text primary key,
  family_id uuid not null references public.lbc_families on delete cascade,
  expires_at timestamptz not null
);

create table public.lbc_homes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  name text not null,
  weekdays int[],            -- días ISO (1=lunes) en que se está en este hogar; null = siempre
  sort int not null default 0
);

create table public.lbc_day_parts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  name text not null,
  emoji text not null default '⭐',
  sort int not null default 0
);

create table public.lbc_kids (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  name text not null,
  avatar text not null default '🐱',
  color text not null default '#FFB5A7',
  has_pin boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.lbc_kid_secrets (
  kid_id uuid primary key references public.lbc_kids on delete cascade,
  pin_hash text
);

create table public.lbc_accounts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  kid_id uuid not null references public.lbc_kids on delete cascade,
  kind text not null check (kind in ('spend','save','goal','extra')),
  name text not null,
  emoji text not null default '💰',
  target_cents bigint,
  percent int not null default 0 check (percent between 0 and 100),
  interest_pct numeric(6,2) not null default 0 check (interest_pct between 0 and 100),
  last_interest date not null default (date_trunc('month', now()))::date,
  sort int not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

-- Libro mayor: los movimientos no se editan ni se borran; los saldos se derivan.
create table public.lbc_transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  kid_id uuid not null references public.lbc_kids on delete cascade,
  account_id uuid not null references public.lbc_accounts on delete cascade,
  amount_cents bigint not null check (amount_cents <> 0),
  kind text not null check (kind in ('allowance','interest','gift','spend','transfer','chore','correction')),
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  idempotency_key text unique
);
create index lbc_transactions_family_idx on public.lbc_transactions (family_id, created_at desc);
create index lbc_transactions_account_idx on public.lbc_transactions (account_id);

create view public.lbc_balances with (security_invoker = true) as
  select a.id as account_id, a.kid_id, a.family_id,
         coalesce(sum(t.amount_cents), 0)::bigint as balance_cents
  from public.lbc_accounts a
  left join public.lbc_transactions t on t.account_id = a.id
  group by a.id;

create table public.lbc_allowance_rules (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  kid_id uuid not null references public.lbc_kids on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  period text not null default 'weekly' check (period in ('daily','weekly','monthly')),
  weekday int not null default 6 check (weekday between 1 and 7),
  monthday int not null default 1 check (monthday between 1 and 31),
  auto_approve boolean not null default true,
  mode text not null default 'fixed' check (mode in ('fixed','required','proportional')),
  start_date date not null default current_date,
  last_period date,
  active boolean not null default true
);

create table public.lbc_allowance_payments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  rule_id uuid not null references public.lbc_allowance_rules on delete cascade,
  kid_id uuid not null references public.lbc_kids on delete cascade,
  period_date date not null,
  amount_cents bigint not null,
  full_cents bigint not null,
  status text not null check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (rule_id, period_date)
);

create table public.lbc_chores (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  home_id uuid references public.lbc_homes on delete set null,
  day_part_id uuid references public.lbc_day_parts on delete set null,
  title text not null,
  description text,
  emoji text not null default '🧹',
  type text not null default 'required' check (type in ('required','reward','grabs')),
  reward_cents bigint not null default 0 check (reward_cents >= 0),
  weight int not null default 1 check (weight between 1 and 10),
  recurrence text not null default 'daily' check (recurrence in ('once','daily','weekly','monthly')),
  weekdays int[] not null default '{1,2,3,4,5,6,7}',
  monthday int,
  due_date date,
  start_date date not null default current_date,
  rotation text not null default 'none' check (rotation in ('none','daily','weekly','monthly')),
  carry_days int not null default 0 check (carry_days between 0 and 14),
  require_photo boolean not null default false,
  reminder_time time,
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.lbc_chore_kids (
  chore_id uuid not null references public.lbc_chores on delete cascade,
  kid_id uuid not null references public.lbc_kids on delete cascade,
  position int not null default 0,
  primary key (chore_id, kid_id)
);

create table public.lbc_completions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  chore_id uuid not null references public.lbc_chores on delete cascade,
  kid_id uuid not null references public.lbc_kids on delete cascade,
  for_date date not null,
  status text not null check (status in ('done','approved','rejected')),
  photo_path text,
  completed_at timestamptz not null default now(),
  reviewed_by uuid,
  unique (chore_id, kid_id, for_date)
);
create index lbc_completions_family_idx on public.lbc_completions (family_id, for_date);

create table public.lbc_pauses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.lbc_families on delete cascade,
  kid_id uuid references public.lbc_kids on delete cascade,
  home_id uuid references public.lbc_homes on delete cascade,
  from_date date not null,
  to_date date not null,
  reason text,
  check (to_date >= from_date)
);

-- ───────────────────────── Ayudas ─────────────────────────

create function public.lbc_is_member(fid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lbc_members where family_id = fid and user_id = auth.uid());
$$;

create function public.lbc_require_member(fid uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if fid is null or not lbc_is_member(fid) then raise exception 'not_member'; end if;
end $$;

create function public.lbc_today(fid uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone timezone)::date from lbc_families where id = fid;
$$;

-- ¿Le toca esta tarea a este niño este día? (sin contar arrastres ni si ya está hecha)
create function public.lbc_chore_due(cid uuid, kid uuid, d date) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  c lbc_chores; n int; idx int; chosen uuid; hw int[];
  dow int := extract(isodow from d)::int;
begin
  select * into c from lbc_chores where id = cid;
  if not found or not c.active or d < c.start_date then return false; end if;
  if c.recurrence = 'once' then
    if c.due_date is distinct from d then return false; end if;
  elsif c.recurrence = 'weekly' then
    if not (dow = any (c.weekdays)) then return false; end if;
  elsif c.recurrence = 'monthly' then
    if extract(day from d)::int <> least(coalesce(c.monthday, 1),
         extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int) then
      return false;
    end if;
  end if;
  if c.home_id is not null then
    select weekdays into hw from lbc_homes where id = c.home_id;
    if hw is not null and not (dow = any (hw)) then return false; end if;
  end if;
  if exists (select 1 from lbc_pauses p
             where p.family_id = c.family_id and d between p.from_date and p.to_date
               and (p.kid_id is null or p.kid_id = kid)
               and (p.home_id is null or p.home_id = c.home_id)) then
    return false;
  end if;
  if not exists (select 1 from lbc_chore_kids where chore_id = cid and kid_id = kid) then return false; end if;
  if c.rotation <> 'none' then
    select count(*) into n from lbc_chore_kids where chore_id = cid;
    idx := case c.rotation
             when 'daily' then d - date '2024-01-01'
             when 'weekly' then (d - date '2024-01-01') / 7
             else extract(year from d)::int * 12 + extract(month from d)::int
           end;
    select ck.kid_id into chosen from lbc_chore_kids ck
      where ck.chore_id = cid order by ck.position, ck.kid_id
      offset (((idx % n) + n) % n) limit 1;
    return chosen = kid;
  end if;
  return true;
end $$;

create function public.lbc_schedule_raw(fid uuid, d_from date, d_to date)
returns table (for_date date, kid_id uuid, chore_id uuid, status text, completion_id uuid, photo_path text, carry_until date)
language sql stable security definer set search_path = public as $$
  select d::date, ck.kid_id, c.id, coalesce(m.status, 'todo'), m.id, m.photo_path, d::date + c.carry_days
  from lbc_chores c
  join lbc_chore_kids ck on ck.chore_id = c.id
  cross join generate_series(d_from::timestamp, d_to::timestamp, interval '1 day') d
  left join lbc_completions m on m.chore_id = c.id and m.kid_id = ck.kid_id and m.for_date = d::date
  where c.family_id = fid
    and lbc_chore_due(c.id, ck.kid_id, d::date)
    and not (c.type = 'grabs' and m.id is null and exists (
          select 1 from lbc_completions o
          where o.chore_id = c.id and o.for_date = d::date and o.kid_id <> ck.kid_id and o.status <> 'rejected'));
$$;

create function public.lbc_schedule(fid uuid, d_from date, d_to date)
returns table (for_date date, kid_id uuid, chore_id uuid, status text, completion_id uuid, photo_path text, carry_until date)
language plpgsql stable security definer set search_path = public as $$
begin
  perform lbc_require_member(fid);
  if d_to - d_from > 120 then raise exception 'range_too_long'; end if;
  return query select * from lbc_schedule_raw(fid, d_from, d_to);
end $$;

-- ───────────────────────── Dinero ─────────────────────────

create function public.lbc_post(fid uuid, kid uuid, acc uuid, amount bigint, k text, n text, key text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if amount = 0 then return; end if;
  insert into lbc_transactions (family_id, kid_id, account_id, amount_cents, kind, note, created_by, idempotency_key)
  values (fid, kid, acc, amount, k, n, auth.uid(), key)
  on conflict (idempotency_key) do nothing;
end $$;

-- Reparte un ingreso entre las cuentas con porcentaje; el resto va a «gastar».
create function public.lbc_post_split(fid uuid, kid uuid, amount bigint, k text, n text, key text) returns void
language plpgsql security definer set search_path = public as $$
declare a record; part bigint; remaining bigint := amount; spend uuid;
begin
  for a in select id, percent from lbc_accounts
           where kid_id = kid and not archived and percent > 0 order by sort, created_at loop
    part := least(remaining, round(amount * a.percent / 100.0)::bigint);
    perform lbc_post(fid, kid, a.id, part, k, n, key || ':' || a.id);
    remaining := remaining - part;
  end loop;
  if remaining > 0 then
    select id into spend from lbc_accounts where kid_id = kid and kind = 'spend' and not archived
      order by sort, created_at limit 1;
    if spend is null then
      select id into spend from lbc_accounts where kid_id = kid order by archived, sort, created_at limit 1;
    end if;
    perform lbc_post(fid, kid, spend, remaining, k, n, key || ':' || spend);
  end if;
end $$;

create function public.lbc_add_money(p_account uuid, p_amount bigint, p_kind text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a lbc_accounts;
begin
  select * into a from lbc_accounts where id = p_account;
  perform lbc_require_member(a.family_id);
  if p_kind not in ('gift','spend','correction') then raise exception 'bad_kind'; end if;
  if p_kind = 'spend' and p_amount > 0 then p_amount := -p_amount; end if;
  perform lbc_post(a.family_id, a.kid_id, a.id, p_amount, p_kind, p_note, null);
end $$;

create function public.lbc_transfer(p_from uuid, p_to uuid, p_amount bigint, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare a lbc_accounts; b lbc_accounts; bal bigint;
begin
  select * into a from lbc_accounts where id = p_from;
  select * into b from lbc_accounts where id = p_to;
  perform lbc_require_member(a.family_id);
  if a.kid_id is distinct from b.kid_id or p_from = p_to or p_amount <= 0 then raise exception 'bad_transfer'; end if;
  select coalesce(sum(amount_cents), 0) into bal from lbc_transactions where account_id = p_from;
  if bal < p_amount then raise exception 'insufficient_funds'; end if;
  perform lbc_post(a.family_id, a.kid_id, a.id, -p_amount, 'transfer', p_note, null);
  perform lbc_post(a.family_id, a.kid_id, b.id, p_amount, 'transfer', p_note, null);
end $$;

-- ───────────────────────── Paga e intereses ─────────────────────────

create function public.lbc_run_due_internal(fid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r lbc_allowance_rules; a lbc_accounts; today date := lbc_today(fid); tz text;
  d date; prev date; n int; payday boolean; amount bigint; total int; done int; pid uuid; ms date; bal bigint;
begin
  select timezone into tz from lbc_families where id = fid;
  for r in select * from lbc_allowance_rules where family_id = fid and active loop
    d := coalesce(r.last_period, r.start_date - 1);
    n := 0;
    while d < today and n < 400 loop
      d := d + 1; n := n + 1;
      payday := case r.period
        when 'daily' then true
        when 'weekly' then extract(isodow from d)::int = r.weekday
        else extract(day from d)::int = least(r.monthday,
               extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int)
      end;
      continue when not payday;
      amount := r.amount_cents;
      if r.mode <> 'fixed' then
        prev := case r.period when 'daily' then d - 1 when 'weekly' then d - 7
                else (d - interval '1 month')::date end;
        select coalesce(sum(c.weight), 0), coalesce(sum(c.weight) filter (where s.status in ('done','approved')), 0)
          into total, done
          from lbc_schedule_raw(fid, greatest(prev, r.start_date), d - 1) s
          join lbc_chores c on c.id = s.chore_id
          where s.kid_id = r.kid_id and c.type = 'required';
        if total > 0 then
          amount := case when r.mode = 'required' then (case when done >= total then r.amount_cents else 0 end)
                         else round(r.amount_cents * done::numeric / total)::bigint end;
        end if;
      end if;
      pid := null;
      insert into lbc_allowance_payments (family_id, rule_id, kid_id, period_date, amount_cents, full_cents, status)
      values (fid, r.id, r.kid_id, d, amount, r.amount_cents, case when r.auto_approve then 'approved' else 'pending' end)
      on conflict (rule_id, period_date) do nothing returning id into pid;
      if pid is not null and r.auto_approve and amount > 0 then
        perform lbc_post_split(fid, r.kid_id, amount, 'allowance', null, 'allowance:' || r.id || ':' || d);
      end if;
    end loop;
    update lbc_allowance_rules set last_period = d where id = r.id and d > coalesce(last_period, r.start_date - 1);
  end loop;

  -- Intereses de los padres: el día 1 de cada mes, sobre el saldo que había al empezar el mes.
  for a in select * from lbc_accounts where family_id = fid and not archived and interest_pct > 0 loop
    ms := (date_trunc('month', a.last_interest) + interval '1 month')::date;
    n := 0;
    while ms <= today and n < 36 loop
      select coalesce(sum(amount_cents), 0) into bal from lbc_transactions
        where account_id = a.id and created_at < (ms::timestamp at time zone tz);
      if bal > 0 then
        perform lbc_post(fid, a.kid_id, a.id, round(bal * a.interest_pct / 100.0)::bigint, 'interest', null,
                         'interest:' || a.id || ':' || ms);
      end if;
      update lbc_accounts set last_interest = ms where id = a.id;
      ms := (ms + interval '1 month')::date; n := n + 1;
    end loop;
  end loop;
end $$;

create function public.lbc_run_due(fid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform lbc_require_member(fid);
  perform lbc_run_due_internal(fid);
end $$;

create function public.lbc_run_all_due() returns void
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  for f in select id from lbc_families loop
    begin
      perform lbc_run_due_internal(f);
    exception when others then raise warning 'lbc_run_due % failed: %', f, sqlerrm;
    end;
  end loop;
end $$;

create function public.lbc_review_allowance(p_payment uuid, p_approve boolean, p_amount bigint default null) returns void
language plpgsql security definer set search_path = public as $$
declare p lbc_allowance_payments; amt bigint;
begin
  select * into p from lbc_allowance_payments where id = p_payment;
  perform lbc_require_member(p.family_id);
  if p.status <> 'pending' then raise exception 'already_reviewed'; end if;
  amt := greatest(coalesce(p_amount, p.amount_cents), 0);
  update lbc_allowance_payments set status = case when p_approve then 'approved' else 'rejected' end, amount_cents = amt
    where id = p.id;
  if p_approve and amt > 0 then
    perform lbc_post_split(p.family_id, p.kid_id, amt, 'allowance', null, 'allowance:' || p.rule_id || ':' || p.period_date);
  end if;
end $$;

-- ───────────────────────── Tareas ─────────────────────────

create function public.lbc_approve_completion_internal(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m lbc_completions; c lbc_chores;
begin
  select * into m from lbc_completions where id = p_id;
  select * into c from lbc_chores where id = m.chore_id;
  update lbc_completions set status = 'approved', reviewed_by = auth.uid() where id = p_id;
  if c.reward_cents > 0 then
    perform lbc_post_split(m.family_id, m.kid_id, c.reward_cents, 'chore', c.title, 'chore:' || m.id);
  end if;
end $$;

create function public.lbc_complete_chore(p_chore uuid, p_kid uuid, p_date date, p_photo text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c lbc_chores; need boolean; cid uuid;
begin
  select * into c from lbc_chores where id = p_chore;
  perform lbc_require_member(c.family_id);
  if not lbc_chore_due(p_chore, p_kid, p_date) then raise exception 'not_due'; end if;
  if c.require_photo and coalesce(p_photo, '') = '' then raise exception 'photo_required'; end if;
  if c.type = 'grabs' and exists (select 1 from lbc_completions o where o.chore_id = p_chore and o.for_date = p_date
                                  and o.kid_id <> p_kid and o.status <> 'rejected') then
    raise exception 'already_taken';
  end if;
  insert into lbc_completions (family_id, chore_id, kid_id, for_date, status, photo_path)
  values (c.family_id, p_chore, p_kid, p_date, 'done', p_photo)
  on conflict (chore_id, kid_id, for_date) do update
    set status = 'done', photo_path = coalesce(excluded.photo_path, lbc_completions.photo_path), completed_at = now()
    where lbc_completions.status = 'rejected'
  returning id into cid;
  if cid is null then
    select id into cid from lbc_completions where chore_id = p_chore and kid_id = p_kid and for_date = p_date;
    return cid;
  end if;
  select chores_need_approval into need from lbc_families where id = c.family_id;
  if not need then perform lbc_approve_completion_internal(cid); end if;
  return cid;
end $$;

create function public.lbc_review_completion(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m lbc_completions;
begin
  select * into m from lbc_completions where id = p_id;
  perform lbc_require_member(m.family_id);
  if m.status = 'approved' then raise exception 'already_approved'; end if;
  if p_approve then perform lbc_approve_completion_internal(p_id);
  else update lbc_completions set status = 'rejected', reviewed_by = auth.uid() where id = p_id;
  end if;
end $$;

create function public.lbc_undo_completion(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m lbc_completions;
begin
  select * into m from lbc_completions where id = p_id;
  perform lbc_require_member(m.family_id);
  if m.status = 'approved' then raise exception 'already_approved'; end if;
  delete from lbc_completions where id = p_id;
end $$;

-- ───────────────────────── Familia, niños y códigos ─────────────────────────

create function public.lbc_create_family(p_name text, p_tz text default 'Europe/Madrid', p_currency text default '€',
                                          p_parts text[] default array['Mañana','Tarde','Noche']) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid; i int; emojis text[] := array['🌅','🎒','🌙'];
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from pg_timezone_names where name = p_tz) then p_tz := 'Europe/Madrid'; end if;
  insert into lbc_families (name, timezone, currency) values (p_name, p_tz, p_currency) returning id into fid;
  insert into lbc_family_secrets (family_id) values (fid);
  insert into lbc_members (family_id, user_id) values (fid, auth.uid());
  for i in 1 .. coalesce(array_length(p_parts, 1), 0) loop
    insert into lbc_day_parts (family_id, name, emoji, sort) values (fid, p_parts[i], coalesce(emojis[i], '⭐'), i);
  end loop;
  return fid;
end $$;

create function public.lbc_create_invite(fid uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare c text;
begin
  perform lbc_require_member(fid);
  delete from lbc_invites where family_id = fid or expires_at < now();
  c := lpad((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  insert into lbc_invites (code, family_id, expires_at) values (c, fid, now() + interval '30 minutes');
  return c;
end $$;

create function public.lbc_join_family(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  perform pg_sleep(0.5); -- frena los intentos a ciegas
  delete from lbc_invites where code = p_code and expires_at > now() returning family_id into fid;
  if fid is null then raise exception 'bad_code'; end if;
  insert into lbc_members (family_id, user_id) values (fid, auth.uid()) on conflict do nothing;
  return fid;
end $$;

create function public.lbc_add_kid(fid uuid, p_name text, p_avatar text, p_color text,
                                    p_spend text default 'Gastar', p_save text default 'Ahorrar') returns uuid
language plpgsql security definer set search_path = public as $$
declare kid uuid;
begin
  perform lbc_require_member(fid);
  insert into lbc_kids (family_id, name, avatar, color, sort)
  values (fid, p_name, p_avatar, p_color, (select coalesce(max(sort), 0) + 1 from lbc_kids where family_id = fid))
  returning id into kid;
  insert into lbc_kid_secrets (kid_id) values (kid);
  insert into lbc_accounts (family_id, kid_id, kind, name, emoji, sort) values
    (fid, kid, 'spend', p_spend, '👛', 1), (fid, kid, 'save', p_save, '🐷', 2);
  return kid;
end $$;

create function public.lbc_set_parent_pin(fid uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform lbc_require_member(fid);
  if coalesce(p_pin, '') = '' then
    update lbc_family_secrets set parent_pin_hash = null where family_id = fid;
    update lbc_families set has_pin = false where id = fid;
  else
    if p_pin !~ '^[0-9]{4,8}$' then raise exception 'bad_pin'; end if;
    update lbc_family_secrets set parent_pin_hash = crypt(p_pin, gen_salt('bf')) where family_id = fid;
    update lbc_families set has_pin = true where id = fid;
  end if;
end $$;

create function public.lbc_check_parent_pin(fid uuid, p_pin text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  perform lbc_require_member(fid);
  select parent_pin_hash into h from lbc_family_secrets where family_id = fid;
  if h is null then return true; end if;
  perform pg_sleep(0.3);
  return h = crypt(coalesce(p_pin, ''), h);
end $$;

create function public.lbc_set_kid_pin(p_kid uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare fid uuid;
begin
  select family_id into fid from lbc_kids where id = p_kid;
  perform lbc_require_member(fid);
  if coalesce(p_pin, '') = '' then
    update lbc_kid_secrets set pin_hash = null where kid_id = p_kid;
    update lbc_kids set has_pin = false where id = p_kid;
  else
    if p_pin !~ '^[0-9]{4}$' then raise exception 'bad_pin'; end if;
    insert into lbc_kid_secrets (kid_id, pin_hash) values (p_kid, crypt(p_pin, gen_salt('bf')))
      on conflict (kid_id) do update set pin_hash = excluded.pin_hash;
    update lbc_kids set has_pin = true where id = p_kid;
  end if;
end $$;

create function public.lbc_check_kid_pin(p_kid uuid, p_pin text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare fid uuid; h text;
begin
  select family_id into fid from lbc_kids where id = p_kid;
  perform lbc_require_member(fid);
  select pin_hash into h from lbc_kid_secrets where kid_id = p_kid;
  if h is null then return true; end if;
  return h = crypt(coalesce(p_pin, ''), h);
end $$;

-- ───────────────────────── Seguridad por fila ─────────────────────────

alter table public.lbc_families enable row level security;
alter table public.lbc_family_secrets enable row level security;
alter table public.lbc_members enable row level security;
alter table public.lbc_invites enable row level security;
alter table public.lbc_homes enable row level security;
alter table public.lbc_day_parts enable row level security;
alter table public.lbc_kids enable row level security;
alter table public.lbc_kid_secrets enable row level security;
alter table public.lbc_accounts enable row level security;
alter table public.lbc_transactions enable row level security;
alter table public.lbc_allowance_rules enable row level security;
alter table public.lbc_allowance_payments enable row level security;
alter table public.lbc_chores enable row level security;
alter table public.lbc_chore_kids enable row level security;
alter table public.lbc_completions enable row level security;
alter table public.lbc_pauses enable row level security;

-- Nada para anónimos, y solo en las tablas de esta app (no se tocan permisos de otras apps del proyecto).
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname like 'lbc\_%' and c.relkind in ('r','v') loop
    execute format('revoke all on public.%I from anon, public', t);
  end loop;
end $$;

create policy lbc_families_sel on public.lbc_families for select to authenticated using (lbc_is_member(id));
create policy lbc_families_upd on public.lbc_families for update to authenticated using (lbc_is_member(id)) with check (lbc_is_member(id));
create policy lbc_members_sel on public.lbc_members for select to authenticated using (lbc_is_member(family_id));

do $$
declare t text;
begin
  foreach t in array array['lbc_homes','lbc_day_parts','lbc_kids','lbc_accounts','lbc_allowance_rules','lbc_chores','lbc_pauses'] loop
    execute format('create policy %I on public.%I for all to authenticated using (lbc_is_member(family_id)) with check (lbc_is_member(family_id))', t || '_all', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['lbc_transactions','lbc_allowance_payments','lbc_completions'] loop
    execute format('create policy %I on public.%I for select to authenticated using (lbc_is_member(family_id))', t || '_sel', t);
    execute format('revoke all on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy lbc_chore_kids_all on public.lbc_chore_kids for all to authenticated
  using (exists (select 1 from public.lbc_chores c where c.id = chore_id and lbc_is_member(c.family_id)))
  with check (exists (select 1 from public.lbc_chores c where c.id = chore_id and lbc_is_member(c.family_id))
              and exists (select 1 from public.lbc_kids k where k.id = kid_id and lbc_is_member(k.family_id)));
grant select, insert, update, delete on public.lbc_chore_kids to authenticated;

revoke all on public.lbc_families, public.lbc_members, public.lbc_family_secrets, public.lbc_kid_secrets, public.lbc_invites from authenticated;
grant select on public.lbc_families, public.lbc_members, public.lbc_balances to authenticated;
grant update (name, currency, timezone, chores_need_approval) on public.lbc_families to authenticated;

-- Funciones: nada para anónimos; las internas solo las ejecuta el servidor.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'lbc\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('lbc_post','lbc_post_split','lbc_run_due_internal','lbc_run_all_due',
                         'lbc_approve_completion_internal','lbc_schedule_raw','lbc_chore_due','lbc_today','lbc_require_member') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- ───────────────────────── Extras propios de Supabase ─────────────────────────

-- Fotos de tareas: bucket privado, una carpeta por familia.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('lbc-photos', 'lbc-photos', false) on conflict do nothing;
    execute $p$create policy lbc_photos_sel on storage.objects for select to authenticated
      using (bucket_id = 'lbc-photos' and public.lbc_is_member(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy lbc_photos_ins on storage.objects for insert to authenticated
      with check (bucket_id = 'lbc-photos' and public.lbc_is_member(((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;

-- Tiempo real: la tablet se actualiza sola cuando un padre cambia algo desde el móvil.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['lbc_families','lbc_kids','lbc_accounts','lbc_transactions','lbc_allowance_rules',
                             'lbc_allowance_payments','lbc_chores','lbc_chore_kids','lbc_completions','lbc_pauses',
                             'lbc_homes','lbc_day_parts'] loop
      execute format('alter publication supabase_realtime add table public.%I', t);
    end loop;
  end if;
end $$;

-- Paga automática: cada hora en punto y cinco (la función ya calcula el día en la zona horaria de la familia).
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('lbc-run-due', '5 * * * *', 'select public.lbc_run_all_due()');
exception when others then
  raise notice 'pg_cron no disponible (%): la paga se calculará al abrir la app', sqlerrm;
end $$;
