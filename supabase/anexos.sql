-- LiDesigner — Anexos em tarefas e eventos (pedidos de exame, receitas, comprovantes).
-- Rode uma vez no Supabase: SQL Editor > New query > cole tudo > Run.
-- Cria o balde PRIVADO "anexos" (nada abre por link público) e deixa cada conta
-- ler, enviar e apagar só os arquivos da própria pasta (o nome da pasta é o id da conta).

insert into storage.buckets (id, name, public, file_size_limit)
values ('anexos', 'anexos', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

drop policy if exists "anexos: dona vê" on storage.objects;
drop policy if exists "anexos: dona envia" on storage.objects;
drop policy if exists "anexos: dona muda" on storage.objects;
drop policy if exists "anexos: dona apaga" on storage.objects;

create policy "anexos: dona vê" on storage.objects for select to authenticated
  using (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "anexos: dona envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "anexos: dona muda" on storage.objects for update to authenticated
  using (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "anexos: dona apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'anexos' and (storage.foldername(name))[1] = auth.uid()::text);
