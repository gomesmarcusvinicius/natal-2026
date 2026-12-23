alter table public.leituras
  drop constraint leituras_quantidade_check,
  add constraint leituras_quantidade_check check (quantidade between 1 and 150);

create or replace function public.registrar_leitura() returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  pessoa uuid := privado.pessoa();
  limite integer := case when privado.administrador() then 150 else 30 end;
begin
  if pessoa is null then return false; end if;

  -- O conflito bloqueia a linha antes de conferir a cota.
  insert into public.leituras as l (pessoa_id, dia, quantidade)
  values (pessoa, (now() at time zone 'America/Sao_Paulo')::date, 1)
  on conflict (pessoa_id, dia) do update
    set quantidade = l.quantidade + 1 where l.quantidade < limite;
  return found;
end;
$$;

revoke all on function public.registrar_leitura() from public, anon, authenticated;
grant execute on function public.registrar_leitura() to authenticated;
