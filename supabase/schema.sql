-- TaskMaster: estrutura do banco com login e RLS.
-- Rode no SQL Editor do projeto Supabase. Pode rodar mais de uma vez.

create table if not exists public.abas (
    user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
    id         text not null,
    nome       text not null check (char_length(nome) between 1 and 60),
    ordem      double precision not null default 0,
    primary key (user_id, id)
);

-- Uma linha por tarefa: cada mudança grava só a tarefa alterada.
create table if not exists public.tarefas (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
    aba_id     text not null,
    titulo     text not null check (char_length(titulo) between 1 and 200),
    descricao  text check (char_length(descricao) <= 2000),
    quando     timestamptz,
    feita      boolean not null default false,
    checklist  jsonb not null default '[]' check (jsonb_typeof(checklist) = 'array'),
    ordem      double precision not null default 0,
    criado_em  timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    foreign key (user_id, aba_id) references public.abas (user_id, id) on delete cascade
);
create index if not exists tarefas_aba_idx on public.tarefas (user_id, aba_id);

create or replace function public.tocar_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.updated_at := now();
    return new;
end $$;
drop trigger if exists tarefas_updated_at on public.tarefas;
create trigger tarefas_updated_at before update on public.tarefas
    for each row execute function public.tocar_updated_at();

-- RLS: cada usuário logado só enxerga e altera os próprios dados. Visitantes: nada.
alter table public.abas    enable row level security;
alter table public.tarefas enable row level security;
revoke all on public.abas, public.tarefas from anon;
grant select, insert, update, delete on public.abas, public.tarefas to authenticated;

drop policy if exists "dono da aba" on public.abas;
create policy "dono da aba" on public.abas for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "dono da tarefa" on public.tarefas;
create policy "dono da tarefa" on public.tarefas for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Tranca a tabela antiga (aberta ao público). Os dados continuam lá para a migração.
do $$
declare p record;
begin
    if to_regclass('public.taskmaster_data') is not null then
        execute 'alter table public.taskmaster_data enable row level security';
        for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'taskmaster_data' loop
            execute format('drop policy %I on public.taskmaster_data', p.policyname);
        end loop;
        execute 'revoke all on public.taskmaster_data from anon, authenticated';
    end if;
end $$;
