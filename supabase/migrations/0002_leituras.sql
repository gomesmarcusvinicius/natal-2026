create table public.leituras (
  pessoa_id uuid references public.pessoas(id) on delete cascade,
  dia date,
  quantidade integer not null check (quantidade between 1 and 30),
  primary key (pessoa_id, dia)
);

alter table public.leituras enable row level security;
revoke all on public.leituras from public, anon, authenticated;

create function public.registrar_leitura() returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  pessoa uuid := privado.pessoa();
begin
  if pessoa is null then return false; end if;

  -- O conflito bloqueia a linha antes de conferir a cota.
  insert into public.leituras as l (pessoa_id, dia, quantidade)
  values (pessoa, (now() at time zone 'America/Sao_Paulo')::date, 1)
  on conflict (pessoa_id, dia) do update
    set quantidade = l.quantidade + 1 where l.quantidade < 30;
  return found;
end;
$$;

revoke all on function public.registrar_leitura() from public, anon, authenticated;
grant execute on function public.registrar_leitura() to authenticated;
