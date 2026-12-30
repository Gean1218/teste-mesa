-- Banco do cardapio em realidade aumentada (Supabase). Pode rodar mais de uma vez.
create table if not exists public.restaurantes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  creditos int not null default 0 check (creditos >= 0), -- cada video gasta 1. So o dono do sistema libera
  criado timestamptz not null default now()
);
create table if not exists public.membros (
  restaurante uuid not null references public.restaurantes on delete cascade,
  usuario uuid not null references auth.users on delete cascade,
  primary key (restaurante, usuario)
);
create table if not exists public.pratos (
  id uuid primary key default gen_random_uuid(),
  restaurante uuid not null references public.restaurantes on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  preco text not null default '' check (char_length(preco) <= 20),
  descricao text not null default '' check (char_length(descricao) <= 300),
  largura numeric(5,1) not null check (largura between 3 and 80), -- cm, maior medida vista de cima
  substitui text check (char_length(substitui) <= 40),            -- prato que este vai trocar no cardapio
  estado text not null default 'enviando' check (estado in ('enviando','na fila','conferindo','montando','otimizando','pronto','falhou')),
  erro text, publicado boolean not null default false,
  modo text not null default 'video' check (modo in ('video','fotos')), partes int not null default 0 check (partes between 0 and 150), tem_foto boolean not null default false,
  giros jsonb not null default '[]' check (jsonb_typeof(giros) = 'array' and jsonb_array_length(giros) <= 12),
  espelhar text check (espelhar in ('z+','z-','x+','x-')),
  forca numeric(3,2) not null default 1 check (forca between 0 and 1), brilho numeric(3,2) check (brilho between 0 and 1),
  refazer boolean not null default false, tarefa text, enviado timestamptz,
  capa text, modelo text, iphone text, luz text, altura numeric(5,1), cor jsonb, bytes int, versao int not null default 0,
  criado timestamptz not null default now(), atualizado timestamptz not null default now()
);
create index if not exists pratos_restaurante on public.pratos (restaurante, criado desc);
create index if not exists pratos_trabalho on public.pratos (criado) where estado <> 'pronto' or refazer;
create index if not exists membros_usuario on public.membros (usuario);
create table if not exists public.lixo (prato uuid primary key, restaurante uuid not null, versao int not null, partes int not null);

create or replace function public.sou_membro(r uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.membros where restaurante = r and usuario = (select auth.uid())) $$;

-- Quem entra cria o proprio restaurante, sem creditos: assim ninguem gasta o KIRI sem voce liberar
create or replace function public.criar_restaurante(nome_r text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; base text; n int := 0; s text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  if (select count(*) from public.membros where usuario = auth.uid()) >= 3 then raise exception 'Limite de 3 restaurantes por conta.'; end if;
  base := left(trim(both '-' from regexp_replace(translate(lower(nome_r), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', '-', 'g')), 50);
  if char_length(base) < 2 then base := 'restaurante'; end if; s := base;
  while exists (select 1 from public.restaurantes where slug = s) loop n := n + 1; s := base || '-' || n; end loop;
  insert into public.restaurantes (nome, slug) values (left(trim(nome_r), 80), s) returning id into i;
  insert into public.membros values (i, auth.uid()); return i;
end $$;

-- Depois que o video subiu: gasta 1 credito e entra na fila
create or replace function public.enviar_prato(p uuid, n_partes int, foto boolean, modo_envio text) returns void language plpgsql security definer set search_path = '' as $$
declare x public.pratos;
begin
  select * into x from public.pratos where id = p for update;
  if x.id is null or not public.sou_membro(x.restaurante) then raise exception 'Prato nao encontrado.'; end if;
  if x.estado not in ('enviando', 'falhou') then raise exception 'Este prato ja esta sendo montado.'; end if;
  if modo_envio = 'fotos' then if n_partes not between 20 and 150 then raise exception 'Envie de 20 a 150 fotos.'; end if;
  elsif modo_envio = 'video' then if n_partes not between 1 and 12 then raise exception 'Envie o video de novo.'; end if;
  else raise exception 'Envie video ou fotos.'; end if;
  update public.restaurantes set creditos = creditos - 1 where id = x.restaurante and creditos > 0;
  if not found then raise exception 'Sem creditos. Fale com o administrador para liberar.'; end if;
  update public.pratos set estado = 'na fila', erro = null, tarefa = null, partes = n_partes, tem_foto = foto, modo = modo_envio where id = p;
end $$;

create or replace function public.publicar_prato(p uuid, no_ar boolean) returns void language plpgsql security definer set search_path = '' as $$
declare x public.pratos;
begin
  select * into x from public.pratos where id = p for update;
  if x.id is null or not public.sou_membro(x.restaurante) then raise exception 'Prato nao encontrado.'; end if;
  if no_ar and x.modelo is null then raise exception 'Espere o prato ficar pronto.'; end if;
  update public.pratos set publicado = no_ar where id = p;
  if no_ar and x.substitui is not null then
    -- se o antigo ja ocupava o lugar de outro prato, o novo herda esse lugar
    update public.pratos n set substitui = coalesce(v.substitui, n.substitui) from public.pratos v where n.id = p and v.restaurante = x.restaurante and v.id::text = x.substitui;
    update public.pratos set publicado = false where restaurante = x.restaurante and id::text = x.substitui;
  end if;
end $$;

-- Cardapio publico: so o que esta no ar, so com as colunas que o cliente precisa
create or replace view public.cardapio with (security_invoker = off, security_barrier = on) as
  select p.id, r.slug, r.nome as restaurante, p.nome, p.preco, p.descricao, p.largura, p.substitui, p.capa, p.modelo, p.iphone, p.luz, p.versao, p.criado
  from public.pratos p join public.restaurantes r on r.id = p.restaurante where p.publicado and p.modelo is not null;
-- Teste no celular antes de publicar: so abre com o codigo do prato
create or replace function public.prova(p uuid) returns table (id uuid, nome text, preco text, descricao text, largura numeric, capa text, modelo text, iphone text, luz text, versao int)
language sql stable security definer set search_path = '' as
$$ select id, nome, preco, descricao, largura, capa, modelo, iphone, luz, versao from public.pratos where pratos.id = p and modelo is not null $$;

create or replace function public.ao_mudar_prato() returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado := now();
  if new.modelo is not null and (new.largura, new.giros, new.espelhar, new.forca, new.brilho) is distinct from (old.largura, old.giros, old.espelhar, old.forca, old.brilho) then new.refazer := true; end if;
  return new;
end $$;
drop trigger if exists ao_mudar on public.pratos;
create trigger ao_mudar before update on public.pratos for each row execute function public.ao_mudar_prato();
create or replace function public.ao_apagar_prato() returns trigger language plpgsql security definer set search_path = '' as
$$ begin insert into public.lixo values (old.id, old.restaurante, old.versao, old.partes) on conflict do nothing; return old; end $$;
drop trigger if exists ao_apagar on public.pratos;
create trigger ao_apagar after delete on public.pratos for each row execute function public.ao_apagar_prato();

-- Devolve o credito quando o video nem chegou a ir para o KIRI
create or replace function public.devolver_credito(r uuid) returns void language sql security definer set search_path = '' as
$$ update public.restaurantes set creditos = creditos + 1 where id = r $$;

-- ---------- quem pode o que ----------
alter table public.restaurantes enable row level security; alter table public.membros enable row level security;
alter table public.pratos enable row level security; alter table public.lixo enable row level security;
revoke all on public.restaurantes, public.membros, public.pratos, public.lixo, public.cardapio from anon, authenticated;
grant select on public.restaurantes, public.membros, public.pratos to authenticated;
grant insert (id, restaurante, nome, preco, descricao, largura, substitui) on public.pratos to authenticated;
grant update (nome, preco, descricao, largura, giros, espelhar, forca, brilho) on public.pratos to authenticated;
grant delete on public.pratos to authenticated;
grant select on public.cardapio to anon, authenticated;
grant select, insert, update, delete on public.restaurantes, public.membros, public.pratos, public.lixo to service_role;
drop policy if exists ver on public.restaurantes; create policy ver on public.restaurantes for select to authenticated using (public.sou_membro(id));
drop policy if exists ver on public.membros; create policy ver on public.membros for select to authenticated using (usuario = (select auth.uid()));
drop policy if exists ver on public.pratos; create policy ver on public.pratos for select to authenticated using (public.sou_membro(restaurante));
drop policy if exists criar on public.pratos; create policy criar on public.pratos for insert to authenticated with check (public.sou_membro(restaurante));
drop policy if exists mudar on public.pratos; create policy mudar on public.pratos for update to authenticated using (public.sou_membro(restaurante)) with check (public.sou_membro(restaurante));
drop policy if exists apagar on public.pratos; create policy apagar on public.pratos for delete to authenticated using (public.sou_membro(restaurante));
revoke execute on function public.sou_membro(uuid), public.criar_restaurante(text), public.enviar_prato(uuid, int, boolean, text), public.publicar_prato(uuid, boolean), public.prova(uuid), public.devolver_credito(uuid), public.ao_mudar_prato(), public.ao_apagar_prato() from public, anon, authenticated;
grant execute on function public.sou_membro(uuid), public.criar_restaurante(text), public.enviar_prato(uuid, int, boolean, text), public.publicar_prato(uuid, boolean) to authenticated;
grant execute on function public.prova(uuid) to anon, authenticated;
grant execute on function public.devolver_credito(uuid) to service_role;

-- ---------- arquivos ----------
insert into storage.buckets (id, name, public, file_size_limit) values ('videos', 'videos', false, 50000000), ('brutos', 'brutos', false, 50000000), ('modelos', 'modelos', true, 50000000)
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit;
-- caminho: restaurante/prato/arquivo. O membro envia e apaga; so o servidor le videos e escreve modelos
create or replace function public.pasta_minha(caminho text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.pratos p join public.membros m on m.restaurante = p.restaurante where m.usuario = (select auth.uid()) and p.restaurante::text = split_part(caminho, '/', 1) and p.id::text = split_part(caminho, '/', 2)) $$;
revoke execute on function public.pasta_minha(text) from public, anon; grant execute on function public.pasta_minha(text) to authenticated;
drop policy if exists mesa_enviar on storage.objects; create policy mesa_enviar on storage.objects for insert to authenticated with check (bucket_id = 'videos' and public.pasta_minha(name));
drop policy if exists mesa_ver on storage.objects; create policy mesa_ver on storage.objects for select to authenticated using (bucket_id = 'videos' and public.pasta_minha(name));
drop policy if exists mesa_trocar on storage.objects; create policy mesa_trocar on storage.objects for update to authenticated using (bucket_id = 'videos' and public.pasta_minha(name)) with check (bucket_id = 'videos' and public.pasta_minha(name));
