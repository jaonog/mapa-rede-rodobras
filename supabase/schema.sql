-- =====================================================================
-- Mapa de Rede Rodobras — esquema do banco (Supabase / PostgreSQL)
-- Rode este arquivo inteiro no SQL Editor do Supabase (uma vez).
-- =====================================================================

-- ---------- Perfis e papéis ----------
-- Todo usuário autenticado lê. Só quem tem papel 'editor' ou 'admin' altera.
create table if not exists public.perfis (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  papel      text not null default 'leitor' check (papel in ('leitor','editor','admin')),
  criado_em  timestamptz not null default now()
);

-- Cria o perfil automaticamente quando um usuário é cadastrado
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (user_id, email) values (new.id, new.email)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.novo_usuario();

create or replace function public.pode_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where user_id = auth.uid() and papel in ('editor','admin'));
$$;

-- ---------- Tabelas ----------
create table if not exists public.unidades (
  id             text primary key,
  nome           text not null,
  ordem          int  not null default 0,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);

create table if not exists public.plantas (
  id             text primary key,
  unidade_id     text not null references public.unidades(id) on update cascade on delete restrict,
  nome           text not null,
  arquivo        text not null,          -- caminho no bucket "mapa" (ex.: plantas/balsas/bloco-adm.png)
  largura        int  not null,          -- largura da imagem em pixels
  altura         int  not null,          -- altura da imagem em pixels
  ordem          int  not null default 0,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists plantas_unidade_idx on public.plantas(unidade_id);

create table if not exists public.pontos (
  id             text primary key,
  planta_id      text not null references public.plantas(id) on delete cascade,
  titulo         text not null,
  categoria      text not null default 'rack' check (categoria in ('rack','switch','concentrador','ap','ponto')),
  local          text default '',
  descricao      text default '',
  x              int  not null,          -- posição em pixels na planta (origem no canto superior esquerdo)
  y              int  not null,
  equipamentos   jsonb not null default '[]'::jsonb,  -- [{nome,tipo,modelo,ip,portas,obs}] ou rack {tipo:'Rack',altura,itens:[{u,...}]}
  fotos          jsonb not null default '[]'::jsonb,  -- [{id: caminho no bucket, legenda}]
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists pontos_planta_idx on public.pontos(planta_id);

-- Atualiza data e autor em toda alteração
create or replace function public.carimbo() returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := coalesce(auth.uid(), new.atualizado_por);
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['unidades','plantas','pontos'] loop
    execute format('drop trigger if exists carimbo on public.%I', t);
    execute format('create trigger carimbo before insert or update on public.%I for each row execute function public.carimbo()', t);
  end loop;
end $$;

-- ---------- Segurança (RLS) ----------
alter table public.perfis   enable row level security;
alter table public.unidades enable row level security;
alter table public.plantas  enable row level security;
alter table public.pontos   enable row level security;

drop policy if exists "perfil proprio" on public.perfis;
create policy "perfil proprio" on public.perfis for select to authenticated using (user_id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['unidades','plantas','pontos'] loop
    execute format('drop policy if exists "ler" on public.%I', t);
    execute format('drop policy if exists "editar" on public.%I', t);
    execute format('create policy "ler" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "editar" on public.%I for all to authenticated using (public.pode_editar()) with check (public.pode_editar())', t);
  end loop;
end $$;

-- ---------- Armazenamento (plantas e fotos) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mapa', 'mapa', false, 20971520, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

drop policy if exists "mapa ler" on storage.objects;
drop policy if exists "mapa enviar" on storage.objects;
drop policy if exists "mapa apagar" on storage.objects;
create policy "mapa ler"    on storage.objects for select to authenticated using (bucket_id = 'mapa');
create policy "mapa enviar" on storage.objects for insert to authenticated with check (bucket_id = 'mapa' and public.pode_editar());
create policy "mapa apagar" on storage.objects for delete to authenticated using (bucket_id = 'mapa' and public.pode_editar());

-- ---------- Tempo real ----------
do $$ begin
  alter publication supabase_realtime add table public.unidades, public.plantas, public.pontos;
exception when duplicate_object then null; end $$;
