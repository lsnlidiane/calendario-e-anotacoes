-- LiDesigner — tranca do conector do Claude. Pode rodar de novo sem problema.
-- O login emprestado ao Claude traz "client_id". Com ele, nenhuma tabela abre
-- direto, nem Finanças nem Cofre: só a função mcp responde.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity
  loop
    execute format('drop policy if exists sem_conector on public.%I', t.relname);
    execute format('create policy sem_conector on public.%I as restrictive for all to authenticated using ((select auth.jwt() ->> ''client_id'') is null) with check ((select auth.jwt() ->> ''client_id'') is null)', t.relname);
  end loop;
end $$;
select count(*) as tabelas_trancadas from pg_policies where policyname = 'sem_conector';
