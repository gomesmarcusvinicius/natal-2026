-- Cada pedido de aprovação é uma rodada, identificada pelo instante do pedido.
alter table public.configuracao add column aprovacao_pedida_em timestamptz;

create table public.assinaturas (
  pessoa_id uuid not null references public.pessoas(id),
  pedida_em timestamptz not null,
  aprovou boolean not null,
  motivo text check (char_length(motivo) <= 300),
  respondida_em timestamptz not null default clock_timestamp(),
  primary key (pessoa_id, pedida_em),
  check (aprovou or coalesce(motivo,'') ~ '[^[:space:]]')
);
alter table public.assinaturas enable row level security;
revoke all on public.assinaturas from public, anon, authenticated, service_role;
grant select on public.assinaturas to authenticated;
create policy ler on public.assinaturas for select to authenticated using (privado.pessoa() is not null);

create function public.pedir_aprovacao() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not privado.administrador() then raise exception 'Somente o administrador pede a aprovação'; end if;
  if exists(select from public.despesas where situacao = 'pendente') then
    raise exception 'Há despesas pendentes';
  end if;
  update public.configuracao set aprovacao_pedida_em = clock_timestamp(), lancamentos_abertos = false where id;
end $$;

-- Só responde quem divide as contas, na rodada que estava vendo. Assinatura dada não muda.
create function public.responder_contas(rodada timestamptz, aprova boolean, motivo_recusa text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- A trava impede que as contas mudem entre a conferência e a assinatura.
  perform from public.configuracao where aprovacao_pedida_em = rodada for share;
  if not found then raise exception 'As contas mudaram' using errcode = 'P0002'; end if;
  insert into public.assinaturas as a (pessoa_id, pedida_em, aprovou, motivo)
    select id, rodada, aprova, case when not aprova then motivo_recusa end
    from public.pessoas where id = privado.pessoa() and pagante
  on conflict (pessoa_id, pedida_em) do update
    set aprovou = excluded.aprovou, motivo = excluded.motivo, respondida_em = clock_timestamp()
    where not a.aprovou;
  if not found then raise exception 'Resposta não aceita'; end if;
end $$;
revoke all on function public.pedir_aprovacao(), public.responder_contas(timestamptz,boolean,text)
  from public, anon, authenticated;
grant execute on function public.pedir_aprovacao(), public.responder_contas(timestamptz,boolean,text)
  to authenticated;

-- Mudou o que o relatório mostra: a rodada acaba e o administrador precisa pedir de novo.
create function privado.encerrar_rodada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'despesas' then
    if (tg_op = 'INSERT' or old.situacao <> 'aprovada') and (tg_op = 'DELETE' or new.situacao <> 'aprovada') then
      return null;
    end if;
  end if;
  update public.configuracao set aprovacao_pedida_em = null where aprovacao_pedida_em is not null;
  return null;
end $$;
revoke all on function privado.encerrar_rodada() from public, anon, authenticated;
create trigger encerrar_rodada after insert or update or delete on public.despesas
  for each row execute function privado.encerrar_rodada();
create trigger encerrar_rodada after insert or update or delete on public.pessoas
  for each row execute function privado.encerrar_rodada();
create trigger encerrar_rodada after update of aluguel_total_centavos on public.configuracao
  for each row execute function privado.encerrar_rodada();
