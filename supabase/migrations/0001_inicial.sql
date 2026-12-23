create table public.familias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (nome ~ '[^[:space:]]')
);

create table public.pessoas (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique references auth.users(id),
  nome text not null check (nome ~ '[^[:space:]]'),
  familia_id uuid not null references public.familias(id),
  pagante boolean not null,
  participa_das_proprias boolean not null default false,
  check (not (pagante and participa_das_proprias)),
  admin boolean not null default false
);
create unique index um_administrador on public.pessoas(admin) where admin;

create table public.configuracao (
  id boolean primary key default true check (id),
  aluguel_total_centavos integer check (aluguel_total_centavos >= 0)
);
insert into public.configuracao default values;

create table public.despesas (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null references public.pessoas(id),
  pago_por_id uuid not null references public.pessoas(id),
  valor_centavos integer not null check (valor_centavos > 0),
  data date not null,
  descricao text not null check (char_length(descricao) <= 200 and descricao ~ '[^[:space:]]'),
  categoria text not null check (categoria in
    ('aluguel','alimentacao','decoracao','transporte','casa_limpeza','lazer','outros')),
  tipo_documento text not null check (tipo_documento in ('nota','pix','sem_comprovante')),
  anexo_path text,
  situacao text not null check (situacao in ('pendente','aprovada','recusada')),
  motivo_recusa text,
  decidida_em timestamptz,
  criada_em timestamptz not null,
  atualizada_em timestamptz not null,
  check ((anexo_path is null) = (tipo_documento = 'sem_comprovante')),
  check (situacao <> 'recusada' or coalesce(motivo_recusa,'') ~ '[^[:space:]]')
);

alter table public.familias enable row level security;
alter table public.pessoas enable row level security;
alter table public.configuracao enable row level security;
alter table public.despesas enable row level security;

revoke all on public.familias, public.pessoas, public.configuracao, public.despesas
  from public, anon, authenticated, service_role;
grant select, insert(nome), update(nome), delete on public.familias to authenticated;
grant select, insert(nome,familia_id,pagante,participa_das_proprias),
  update(nome,familia_id,pagante,participa_das_proprias), delete
  on public.pessoas to authenticated;
grant select, update(aluguel_total_centavos) on public.configuracao to authenticated;
grant select, insert, update, delete on public.despesas to authenticated;
grant select, insert, update on public.familias, public.pessoas to service_role;
grant select on public.despesas, public.configuracao to service_role;

create schema if not exists privado;
grant usage on schema privado to authenticated;

create function privado.pessoa() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.pessoas where auth_id = auth.uid()
$$;
create function privado.administrador() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from public.pessoas where auth_id = auth.uid() and admin)
$$;
create function privado.caminho_valido(caminho text, pasta uuid) returns boolean
language sql immutable set search_path = '' as $$
  select caminho ~ ('^' || pasta::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|pdf)$')
$$;
revoke all on function privado.pessoa(), privado.administrador(), privado.caminho_valido(text,uuid)
  from public, anon;
grant execute on function privado.pessoa(), privado.administrador(), privado.caminho_valido(text,uuid)
  to authenticated;

create policy ler on public.familias for select to authenticated using (privado.pessoa() is not null);
create policy ler on public.pessoas for select to authenticated using (privado.pessoa() is not null);
create policy ler on public.configuracao for select to authenticated using (privado.pessoa() is not null);
create policy ler on public.despesas for select to authenticated using (privado.pessoa() is not null);
create policy administrar on public.familias to authenticated using (privado.administrador());
create policy administrar on public.configuracao to authenticated using (privado.administrador());
create policy cadastrar on public.pessoas for insert to authenticated with check (privado.administrador());
create policy editar on public.pessoas for update to authenticated using (privado.administrador());
create policy excluir on public.pessoas for delete to authenticated
  using (privado.administrador() and auth_id is null and not admin);

create policy lancar on public.despesas for insert to authenticated
  with check (autor_id = privado.pessoa());
create policy editar on public.despesas for update to authenticated
  using (privado.administrador() or (autor_id = privado.pessoa() and situacao <> 'aprovada'));
create policy excluir on public.despesas for delete to authenticated
  using (privado.administrador() or (autor_id = privado.pessoa() and situacao <> 'aprovada'));

create function privado.validar_despesa() returns trigger
language plpgsql set search_path = '' as $$
declare
  administrador boolean := privado.administrador();
  agora timestamptz := clock_timestamp();
  pasta uuid;
begin
  if tg_op = 'INSERT' then
    new.autor_id := privado.pessoa();
    new.situacao := case when administrador then 'aprovada' else 'pendente' end;
    new.criada_em := agora;
    new.decidida_em := case when administrador then agora end;
  else
    if new.id is distinct from old.id or new.autor_id is distinct from old.autor_id
       or new.criada_em is distinct from old.criada_em or new.decidida_em is distinct from old.decidida_em then
      raise exception 'Identificação, autoria e datas são controladas pelo banco';
    end if;
    agora := greatest(agora, old.atualizada_em + interval '1 microsecond');
    if not administrador then
      if new.situacao is distinct from old.situacao and new.situacao <> 'pendente' then
        raise exception 'Somente o administrador decide';
      end if;
      new.situacao := 'pendente';
    elsif new.situacao is distinct from old.situacao then
      new.decidida_em := agora;
    end if;
  end if;

  new.atualizada_em := agora;
  if new.situacao = 'pendente' then new.decidida_em := null; end if;
  if new.situacao <> 'recusada' then new.motivo_recusa := null; end if;

  if new.anexo_path is not null and (tg_op = 'INSERT' or new.anexo_path is distinct from old.anexo_path) then
    select auth_id into pasta from public.pessoas where id = new.autor_id;
    if (privado.caminho_valido(new.anexo_path,pasta)
        or (administrador and privado.caminho_valido(new.anexo_path,auth.uid()))) is not true then
      raise exception 'Caminho de comprovante inválido';
    end if;
  end if;
  return new;
end $$;
revoke all on function privado.validar_despesa() from public, anon, authenticated;
create trigger validar before insert or update on public.despesas
  for each row execute function privado.validar_despesa();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('comprovantes','comprovantes',false,5242880,array['image/jpeg','application/pdf']);
create policy enviar_comprovante on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and privado.pessoa() is not null
              and privado.caminho_valido(name,auth.uid()));
create policy ler_comprovante on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and privado.pessoa() is not null and (
    privado.administrador() or (storage.foldername(name))[1] = auth.uid()::text
    or exists(select from public.despesas where anexo_path = storage.objects.name and autor_id = privado.pessoa())
  ));
create policy apagar_comprovante on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and privado.pessoa() is not null and (
    privado.administrador() or (
      ((storage.foldername(name))[1] = auth.uid()::text or exists(
        select from public.despesas where anexo_path = storage.objects.name and autor_id = privado.pessoa()
      ))
      and not exists(select from public.despesas where anexo_path = storage.objects.name and situacao = 'aprovada')
    )
  ));
