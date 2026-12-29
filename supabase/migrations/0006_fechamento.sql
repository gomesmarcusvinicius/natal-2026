-- Quem divide as despesas pode ficar fora só do aluguel.
alter table public.pessoas add column isento_aluguel boolean not null default false;

-- Com os lançamentos interrompidos, só o administrador inclui despesas.
alter table public.configuracao add column lancamentos_abertos boolean not null default true;
grant update(lancamentos_abertos) on public.configuracao to authenticated;
create policy lancamentos_abertos on public.despesas as restrictive for insert to authenticated
  with check (privado.administrador() or (select lancamentos_abertos from public.configuracao));
