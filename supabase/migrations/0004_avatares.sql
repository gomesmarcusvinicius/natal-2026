-- Desenhos das pessoas: só quem está vinculado à casa vê. Sem política de envio: só o serviço grava.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('avatares','avatares',false,204800,array['image/webp']);
create policy ler_avatar on storage.objects for select to authenticated
  using (bucket_id = 'avatares' and privado.pessoa() is not null);
