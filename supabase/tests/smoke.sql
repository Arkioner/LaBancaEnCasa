-- Prueba de humo del esquema. Se ejecuta sobre una base desechable (ver README).
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

select lbc_create_family('Casa de prueba') as fid \gset
select lbc_add_kid(:'fid', 'Ana', '🐱', '#FFB5A7') as ana \gset
select lbc_add_kid(:'fid', 'Leo', '🐶', '#B8E0D2') as leo \gset
select id as ana_save from lbc_accounts where kid_id = :'ana' and kind = 'save' \gset
select id as ana_spend from lbc_accounts where kid_id = :'ana' and kind = 'spend' \gset
update lbc_accounts set percent = 30, interest_pct = 10, last_interest = (date_trunc('month', now()) - interval '2 month')::date where id = :'ana_save';

-- Paga semanal de 5,00 que empezó hace 28 días: deben caer exactamente 4 pagas, una sola vez.
insert into lbc_allowance_rules (family_id, kid_id, amount_cents, period, weekday, start_date)
values (:'fid', :'ana', 500, 'weekly', extract(isodow from current_date)::int, current_date - 27);
select lbc_run_due(:'fid'); select lbc_run_due(:'fid');
do $$ declare n int; s bigint; sv bigint; begin
  select count(*) into n from lbc_allowance_payments;
  select sum(amount_cents) into s from lbc_transactions where kind = 'allowance';
  select sum(amount_cents) into sv from lbc_transactions t join lbc_accounts a on a.id = t.account_id where a.kind = 'save' and t.kind = 'allowance';
  assert n = 4, 'pagas: ' || n; assert s = 2000, 'total paga: ' || s; assert sv = 600, 'reparto 30%: ' || sv;
end $$;

-- Paga con aprobación y proporcional a tareas obligatorias (Leo hace 1 de 2 días).
insert into lbc_chores (family_id, title, type, recurrence, start_date, reward_cents)
values (:'fid', 'Hacer la cama', 'required', 'daily', current_date - 2, 0) returning id as cama \gset
insert into lbc_chore_kids values (:'cama', :'leo', 0);
select lbc_complete_chore(:'cama', :'leo', current_date - 1) as comp \gset
insert into lbc_allowance_rules (family_id, kid_id, amount_cents, period, auto_approve, mode, start_date)
values (:'fid', :'leo', 200, 'daily', false, 'proportional', current_date - 2);
select lbc_run_due(:'fid');
do $$ declare a bigint[]; begin
  select array_agg(amount_cents order by period_date) into a from lbc_allowance_payments where status = 'pending';
  assert a = array[200, 0, 200]::bigint[], 'proporcional: ' || a::text;  -- día 1 sin periodo previo, día 2: 0/1, hoy: 1/1
end $$;
select lbc_review_allowance(id, true) from lbc_allowance_payments where status = 'pending' and amount_cents > 0;

-- Tarea con recompensa y aprobación; tarea «libre» que solo hace uno; rotación diaria.
insert into lbc_chores (family_id, title, type, recurrence, reward_cents, carry_days)
values (:'fid', 'Sacar la basura', 'grabs', 'daily', 150, 2) returning id as basura \gset
insert into lbc_chore_kids values (:'basura', :'ana', 0), (:'basura', :'leo', 1);
select lbc_complete_chore(:'basura', :'ana', current_date) as c2 \gset
do $$ begin
  perform lbc_complete_chore((select id from lbc_chores where title = 'Sacar la basura'), (select id from lbc_kids where name = 'Leo'), current_date);
  raise exception 'debía fallar';
exception when others then assert sqlerrm = 'already_taken', sqlerrm; end $$;
select lbc_review_completion(:'c2', true);
insert into lbc_chores (family_id, title, recurrence, rotation) values (:'fid', 'Poner la mesa', 'daily', 'daily') returning id as mesa \gset
insert into lbc_chore_kids values (:'mesa', :'ana', 0), (:'mesa', :'leo', 1);
do $$ declare n int; r int; g int; begin
  select count(*) into r from lbc_transactions where kind = 'chore';
  select count(*) into n from lbc_schedule((select id from lbc_families), current_date, current_date + 1) s join lbc_chores c on c.id = s.chore_id where c.title = 'Poner la mesa';
  select count(*) into g from lbc_schedule((select id from lbc_families), current_date, current_date) s join lbc_chores c on c.id = s.chore_id where c.title = 'Sacar la basura';
  assert r = 2, 'recompensa repartida 70/30: ' || r; assert n = 2, 'rotación: ' || n; assert g = 1, 'libre ya cogida: ' || g;
end $$;

-- Pausa: durante las vacaciones no toca nada.
insert into lbc_pauses (family_id, from_date, to_date) values (:'fid', current_date + 10, current_date + 12);
do $$ declare n int; begin
  select count(*) into n from lbc_schedule((select id from lbc_families), current_date + 10, current_date + 12);
  assert n = 0, 'pausa: ' || n;
end $$;

-- Traspaso, gasto y PIN.
select lbc_transfer(:'ana_spend', :'ana_save', 100);
select lbc_add_money(:'ana_spend', 250, 'spend', 'cromos');
select lbc_set_parent_pin(:'fid', '1234'); select lbc_set_kid_pin(:'ana', '0000');
do $$ declare f uuid := (select id from lbc_families); begin
  assert lbc_check_parent_pin(f, '1234') and not lbc_check_parent_pin(f, '9999'), 'pin padres';
  assert not lbc_check_kid_pin((select id from lbc_kids where name = 'Ana'), '1111'), 'pin niño';
  assert (select count(*) from lbc_transactions where kind = 'interest') = 0, 'sin intereses: no había saldo al empezar el mes';
end $$;

-- El libro mayor no se puede tocar a mano.
do $$ begin
  insert into lbc_transactions (family_id, kid_id, account_id, amount_cents, kind)
  select family_id, kid_id, id, 99999, 'gift' from lbc_accounts limit 1;
  raise exception 'debía fallar';
exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from lbc_family_secrets; raise exception 'debía fallar';
exception when insufficient_privilege then null; end $$;
select lbc_create_invite(:'fid') as code \gset

-- Otra persona no ve nada… hasta que entra con el código.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$ begin
  assert (select count(*) from lbc_kids) = 0 and (select count(*) from lbc_transactions) = 0 and (select count(*) from lbc_balances) = 0, 'fuga entre familias';
  begin perform lbc_run_due((select id from lbc_families)); exception when others then assert sqlerrm = 'not_member', sqlerrm; end;
end $$;
select lbc_join_family(:'code');
do $$ begin assert (select count(*) from lbc_kids) = 2, 'tras unirse'; end $$;

set role anon;
do $$ begin perform 1 from lbc_kids; raise exception 'debía fallar';
exception when insufficient_privilege then null; end $$;
reset role;
select a.name, k.name kid, b.balance_cents from lbc_balances b join lbc_accounts a on a.id = b.account_id join lbc_kids k on k.id = a.kid_id order by 2, 1;
\echo OK

-- ── Segunda entrega: una tablet vinculada como dispositivo no tiene permisos de padres ──
insert into auth.users values ('00000000-0000-0000-0000-000000000003');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select id as fid from lbc_families \gset
select lbc_create_invite(:'fid', 'device') as dcode \gset
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
select lbc_join_family(:'dcode');
do $$
declare f uuid := (select id from lbc_families); ana uuid := (select id from lbc_kids where name = 'Ana');
  acc uuid := (select id from lbc_accounts where kid_id = ana and kind = 'spend'); n int;
begin
  assert (select count(*) from lbc_kids) = 2, 'el dispositivo ve a los niños';
  assert not lbc_is_parent(f), 'no es padre';
  begin perform lbc_add_money(acc, 99999, 'gift'); raise exception 'debía fallar';
  exception when others then assert sqlerrm = 'not_parent', 'ingresar: ' || sqlerrm; end;
  begin perform lbc_set_parent_pin(f, ''); raise exception 'debía fallar';
  exception when others then assert sqlerrm = 'not_parent', 'quitar código: ' || sqlerrm; end;
  begin perform lbc_create_invite(f, 'parent'); raise exception 'debía fallar';
  exception when others then assert sqlerrm = 'not_parent', 'invitar: ' || sqlerrm; end;
  begin perform lbc_review_completion((select id from lbc_completions limit 1), true); raise exception 'debía fallar';
  exception when others then assert sqlerrm = 'not_parent', 'aprobar: ' || sqlerrm; end;
  update lbc_kids set name = 'Hackeada' where id = ana; get diagnostics n = row_count;
  assert n = 0, 'no puede editar niños';
  update lbc_allowance_rules set amount_cents = 999999; get diagnostics n = row_count;
  assert n = 0, 'no puede cambiar la paga';
  delete from lbc_chores; get diagnostics n = row_count;
  assert n = 0, 'no puede borrar tareas';
  begin insert into lbc_chores (family_id, title) values (f, 'x'); raise exception 'debía fallar';
  exception when insufficient_privilege then null; end;
  -- lo que sí puede: marcar una tarea y comprobar el código de un niño
  perform lbc_complete_chore((select id from lbc_chores where title = 'Poner la mesa'),
    (select s.kid_id from lbc_schedule(f, current_date, current_date) s join lbc_chores c on c.id = s.chore_id where c.title = 'Poner la mesa'), current_date);
  assert lbc_check_kid_pin(ana, '0000'), 'código de niño';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select lbc_remove_device(:'fid', '00000000-0000-0000-0000-000000000003');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$ begin assert (select count(*) from lbc_kids) = 0, 'dispositivo desvinculado'; end $$;
reset role;
\echo OK2
