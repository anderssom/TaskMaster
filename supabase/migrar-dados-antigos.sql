-- Copia a lista antiga (linha 'taskmaster_board' de taskmaster_data) para a sua conta.
-- Rode DEPOIS de schema.sql e DEPOIS do seu primeiro login no site novo.
-- Troque o e-mail abaixo. Se rodar de novo por engano, ele para sem duplicar nada.

do $$
declare
    v_email text := 'SEU_EMAIL_AQUI';
    v_user  uuid;
    v_dados jsonb;
begin
    select id into v_user from auth.users where email = v_email;
    if v_user is null then
        raise exception 'Usuário % não encontrado: faça login no site novo primeiro.', v_email;
    end if;
    select content into v_dados from public.taskmaster_data where id = 'taskmaster_board';
    if v_dados is null then
        raise exception 'Linha taskmaster_board não encontrada em taskmaster_data.';
    end if;
    if exists (select 1 from public.tarefas where user_id = v_user) then
        raise exception 'Esta conta já tem tarefas: a migração não foi repetida.';
    end if;

    insert into public.abas (user_id, id, nome, ordem)
    select v_user, a ->> 'id', left(coalesce(nullif(trim(a ->> 'nome'), ''), 'Sem nome'), 60), n
    from jsonb_array_elements(v_dados -> 'abas') with ordinality as t(a, n)
    on conflict (user_id, id) do update set nome = excluded.nome, ordem = excluded.ordem;

    insert into public.tarefas (user_id, aba_id, titulo, descricao, feita, checklist, ordem, criado_em)
    select v_user, t ->> 'abaId',
           left(coalesce(nullif(trim(t ->> 'title'), ''), 'Sem título'), 200),
           left(nullif(trim(t ->> 'desc'), ''), 2000),
           coalesce((t ->> 'completed')::boolean, false),
           coalesce(t -> 'checklist', '[]'::jsonb), n,
           -- o app antigo usava a hora da criação, em milissegundos, como id
           case when (t ->> 'id') ~ '^1\d{12}$' then to_timestamp((t ->> 'id')::bigint / 1000.0) else now() end
    from jsonb_array_elements(coalesce(v_dados -> 'tarefas', '[]'::jsonb)) with ordinality as x(t, n);
end $$;
