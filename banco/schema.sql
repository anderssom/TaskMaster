-- TaskMaster: estrutura do banco com login e RLS.
-- Rode no SQL Editor do Neon, com Auth e Data API ligados. Pode rodar mais de uma vez.

-- Só as contas desta lista podem guardar dados (veja o README).
create schema if not exists privado;
revoke all on schema privado from public;
create table if not exists privado.donos (user_id text primary key);

create table if not exists public.abas (
    user_id    text not null default auth.user_id() references privado.donos (user_id) on delete cascade,
    id         text not null,
    nome       text not null check (char_length(nome) between 1 and 60),
    ordem      double precision not null default 0,
    primary key (user_id, id)
);

-- Uma linha por tarefa: cada mudança grava só a tarefa alterada.
create table if not exists public.tarefas (
    id         uuid primary key default gen_random_uuid(),
    user_id    text not null default auth.user_id() references privado.donos (user_id) on delete cascade,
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
revoke all on public.abas, public.tarefas from anonymous;
grant usage on schema public to authenticated, anonymous;
grant select, insert, update, delete on public.abas, public.tarefas to authenticated;

drop policy if exists "dono da aba" on public.abas;
create policy "dono da aba" on public.abas for all to authenticated
    using ((select auth.user_id()) = user_id) with check ((select auth.user_id()) = user_id);
drop policy if exists "dono da tarefa" on public.tarefas;
create policy "dono da tarefa" on public.tarefas for all to authenticated
    using ((select auth.user_id()) = user_id) with check ((select auth.user_id()) = user_id);
