import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

export const banco = new PGlite()
export const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
export const sql = async (texto: string) => (await banco.query<Record<string,unknown>>(texto)).rows

export async function entrar(n: number) {
  await banco.exec(`set role authenticated;
    set request.jwt.claims = '{"sub":"${id(n)}"}';`)
}

export async function preparar() {
  await banco.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid
    $$;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text, name text, primary key(bucket_id,name));
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql immutable as $$
      select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1]
    $$;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant select on storage.buckets to service_role;
    grant all on storage.objects to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    insert into auth.users values ('${id(1)}'),('${id(2)}'),('${id(3)}'),('${id(4)}');
  `)
  await banco.exec(readFileSync('supabase/migrations/0001_inicial.sql','utf8'))
  await banco.exec(readFileSync('supabase/migrations/0004_avatares.sql','utf8'))
  await banco.exec(readFileSync('supabase/migrations/0005_itens.sql','utf8'))
  await banco.exec(readFileSync('supabase/migrations/0006_fechamento.sql','utf8'))
  await banco.exec(readFileSync('supabase/migrations/0007_aprovacao_contas.sql','utf8'))
  await banco.exec(`
    set role service_role;
    insert into familias(id,nome) values ('${id(10)}','Lua');
    insert into pessoas(id,auth_id,nome,familia_id,pagante,admin) values
      ('${id(11)}','${id(1)}','Sol','${id(10)}',true,false),
      ('${id(12)}','${id(2)}','Mar','${id(10)}',true,true),
      ('${id(13)}','${id(3)}','Céu','${id(10)}',false,false),
      ('${id(14)}',null,'Flor','${id(10)}',false,false);
  `)
}
