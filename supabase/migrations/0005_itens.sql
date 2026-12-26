-- Itens de cada despesa, com categoria própria. Nulo: aluguel e despesas antigas sem itens.
create function privado.itens_validos(itens jsonb, total integer) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  item jsonb;
  soma numeric := 0;
begin
  if jsonb_typeof(itens) <> 'array' or jsonb_array_length(itens) not between 1 and 300 then return false; end if;
  for item in select value from jsonb_array_elements(itens) loop
    if (
      jsonb_typeof(item->'nome') = 'string' and item->>'nome' ~ '[^[:space:]]' and char_length(item->>'nome') <= 200
      and jsonb_typeof(item->'quantidade') = 'number' and (item->>'quantidade')::numeric > 0
      and item->>'unidade' in ('un','kg','g','l','ml','pct','cx','dz')
      and jsonb_typeof(item->'unitarioCentavos') = 'number' and (item->>'unitarioCentavos')::numeric > 0
      and jsonb_typeof(item->'totalCentavos') = 'number' and (item->>'totalCentavos')::numeric > 0
      and (item->>'totalCentavos')::numeric % 1 = 0
      and item->>'categoria' in ('alimentacao','bebidas','higiene','limpeza','utilidades',
                                 'decoracao','transporte','lazer','outros')
    ) is not true then return false; end if;
    soma := soma + (item->>'totalCentavos')::numeric;
  end loop;
  return soma = total;
end $$;
revoke all on function privado.itens_validos(jsonb,integer) from public, anon;
grant execute on function privado.itens_validos(jsonb,integer) to authenticated;

alter table public.despesas
  add column itens jsonb,
  add constraint despesas_itens_check
    check (itens is null or (categoria <> 'aluguel' and privado.itens_validos(itens, valor_centavos))),
  drop constraint despesas_categoria_check,
  add constraint despesas_categoria_check check (categoria in
    ('aluguel','alimentacao','decoracao','transporte','casa_limpeza','lazer','outros',
     'bebidas','higiene','limpeza','utilidades'));
