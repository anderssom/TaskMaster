-- TaskMaster: permite que o robô Zé crie tarefas, e só isso (não lê, não muda, não apaga).
-- Rode depois de schema.sql e do primeiro login. O Zé manda uma chave própria; o banco guarda só o hash dela.

create schema if not exists privado;
revoke all on schema privado from public;
create table if not exists privado.ze (
    chave_hash bytea primary key,
    user_id    uuid not null references auth.users (id) on delete cascade
);

create or replace function public.ze_criar(p_chave text, p_titulo text, p_quando timestamptz default null, p_descricao text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    v_user uuid;
    v_onde text;
    v_aba  text;
begin
    select z.user_id into v_user from privado.ze z where z.chave_hash = sha256(convert_to(p_chave, 'UTF8'));
    if v_user is null then
        raise exception 'chave recusada' using errcode = '42501';
    end if;
    if nullif(trim(p_titulo), '') is null then
        raise exception 'faltou o nome' using errcode = '22023';
    end if;
    if (select count(*) from public.tarefas t where t.user_id = v_user and t.criado_em > now() - interval '1 day') >= 100 then
        raise exception 'muitas tarefas hoje' using errcode = '54000';
    end if;
    select a.id, a.nome into v_aba, v_onde from public.abas a where a.user_id = v_user order by a.ordem limit 1;
    if v_aba is null then
        raise exception 'abra o TaskMaster uma vez antes' using errcode = '22023';
    end if;
    insert into public.tarefas (user_id, aba_id, titulo, descricao, quando, ordem)
    values (v_user, v_aba, left(trim(p_titulo), 200), left(nullif(trim(p_descricao), ''), 2000), p_quando,
            coalesce((select min(t.ordem) from public.tarefas t where t.user_id = v_user), 0) - 1);
    return jsonb_build_object('ok', true, 'onde', v_onde);
end $$;
revoke all on function public.ze_criar(text, text, timestamptz, text) from public;
grant execute on function public.ze_criar(text, text, timestamptz, text) to anon;

-- Para ligar o Zé (troque os dois valores; não guarde a chave neste arquivo):
-- insert into privado.ze select sha256(convert_to('CHAVE_DO_ZE', 'UTF8')), id from auth.users where email = 'SEU_EMAIL_AQUI';
-- Para desligar: delete from privado.ze;
