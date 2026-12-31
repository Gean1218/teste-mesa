-- Banco do cardapio em realidade aumentada (Supabase). Pode rodar mais de uma vez.
-- Ninguem fala direto com o banco: so a API (supabase/functions/api) usa estas tabelas e funcoes. Site e visitantes nao tem permissao nenhuma.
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
-- conserto automatico do lado que o video nao mostrou
alter table public.pratos add column if not exists conserto boolean not null default true;
create index if not exists pratos_restaurante on public.pratos (restaurante, criado desc);
create index if not exists pratos_trabalho on public.pratos (criado) where estado <> 'pronto' or refazer;
create index if not exists membros_usuario on public.membros (usuario);
create table if not exists public.lixo (prato uuid primary key, restaurante uuid not null, versao int not null, partes int not null);

-- ---------- tira o acesso direto que existia antes da API ----------
drop policy if exists ver on public.restaurantes; drop policy if exists ver on public.membros; drop policy if exists ver on public.pratos;
drop policy if exists criar on public.pratos; drop policy if exists mudar on public.pratos; drop policy if exists apagar on public.pratos;
drop policy if exists mesa_enviar on storage.objects; drop policy if exists mesa_ver on storage.objects; drop policy if exists mesa_trocar on storage.objects;
drop function if exists public.pasta_minha(text); drop function if exists public.sou_membro(uuid); drop function if exists public.criar_restaurante(text);
drop function if exists public.enviar_prato(uuid, int, boolean, text); drop function if exists public.publicar_prato(uuid, boolean); drop function if exists public.devolver_credito(uuid); drop function if exists public.prova(uuid);

-- ---------- funcoes da API. "u" e o usuario que a API ja conferiu pelo login ----------
create or replace function public.prato_de(u uuid, p uuid) returns public.pratos language plpgsql set search_path = '' as $$
declare x public.pratos;
begin
  select a.* into x from public.pratos a join public.membros m on m.restaurante = a.restaurante where a.id = p and m.usuario = u for update of a;
  if x.id is null then raise exception 'Prato não encontrado.'; end if;
  return x;
end $$;

create or replace function public.meus_restaurantes(u uuid) returns table (id uuid, nome text, slug text, creditos int) language sql stable set search_path = '' as
$$ select r.id, r.nome, r.slug, r.creditos from public.restaurantes r join public.membros m on m.restaurante = r.id where m.usuario = u order by r.criado $$;

-- Restaurante novo comeca sem creditos: assim ninguem gasta o KIRI sem voce liberar
create or replace function public.criar_restaurante(u uuid, nome_r text) returns uuid language plpgsql set search_path = '' as $$
declare i uuid; base text; n int := 0; s text;
begin
  perform pg_advisory_xact_lock(hashtext(u::text));
  if (select count(*) from public.membros where usuario = u) >= 3 then raise exception 'Limite de 3 restaurantes por conta.'; end if;
  base := trim(both '-' from left(trim(both '-' from regexp_replace(translate(lower(nome_r), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', '-', 'g')), 50));
  if char_length(base) < 2 then base := 'restaurante'; end if; s := base;
  while exists (select 1 from public.restaurantes where slug = s) loop n := n + 1; s := base || '-' || n; end loop;
  insert into public.restaurantes (nome, slug) values (left(trim(nome_r), 80), s) returning id into i;
  insert into public.membros values (i, u); return i;
end $$;

create or replace function public.meus_pratos(u uuid, r uuid) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.membros where restaurante = r and usuario = u) then raise exception 'Restaurante não encontrado.'; end if;
  return jsonb_build_object('creditos', (select creditos from public.restaurantes where id = r), 'pratos', coalesce((select jsonb_agg(jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'preco', p.preco, 'descricao', p.descricao, 'largura', p.largura, 'altura', p.altura, 'substitui', p.substitui, 'estado', p.estado, 'erro', p.erro,
    'publicado', p.publicado, 'modo', p.modo, 'partes', p.partes, 'tem_foto', p.tem_foto, 'giros', p.giros, 'espelhar', p.espelhar, 'conserto', p.conserto, 'forca', p.forca, 'brilho', p.brilho,
    'refazer', p.refazer, 'capa', p.capa, 'modelo', p.modelo, 'luz', p.luz, 'versao', p.versao) order by p.criado desc) from public.pratos p where p.restaurante = r), '[]'));
end $$;

-- So quem tem credito abre um envio, e no maximo 5 pela metade: assim ninguem enche o armazenamento
create or replace function public.criar_prato(u uuid, r uuid, d jsonb) returns uuid language plpgsql set search_path = '' as $$
declare i uuid; c int;
begin
  select x.creditos into c from public.restaurantes x join public.membros m on m.restaurante = x.id where x.id = r and m.usuario = u for update of x;
  if c is null then raise exception 'Restaurante não encontrado.'; end if;
  if c < 1 then raise exception 'Sem créditos para montar pratos. Peça a liberação ao administrador.'; end if;
  if (select count(*) from public.pratos where restaurante = r and estado = 'enviando') >= 5 then raise exception 'Há 5 envios pela metade. Apague os que não terminaram e tente de novo.'; end if;
  insert into public.pratos (restaurante, nome, preco, descricao, largura, substitui)
    values (r, d->>'nome', coalesce(d->>'preco', ''), coalesce(d->>'descricao', ''), (d->>'largura')::numeric, d->>'substitui') returning id into i;
  return i;
end $$;

-- Pasta onde o envio pode gravar. So enquanto o prato ainda esta sendo enviado
create or replace function public.pasta_envio(u uuid, p uuid) returns text language plpgsql set search_path = '' as $$
declare x public.pratos := public.prato_de(u, p);
begin if x.estado <> 'enviando' then raise exception 'Este prato já foi enviado.'; end if; return x.restaurante || '/' || x.id; end $$;

create or replace function public.mudar_prato(u uuid, p uuid, d jsonb) returns void language plpgsql set search_path = '' as $$
declare x public.pratos := public.prato_de(u, p);
begin
  update public.pratos set
    nome = case when d ? 'nome' then d->>'nome' else nome end, preco = case when d ? 'preco' then d->>'preco' else preco end,
    descricao = case when d ? 'descricao' then d->>'descricao' else descricao end, largura = case when d ? 'largura' then (d->>'largura')::numeric else largura end,
    giros = case when d ? 'giros' then d->'giros' else giros end, espelhar = case when d ? 'espelhar' then d->>'espelhar' else espelhar end,
    forca = case when d ? 'forca' then (d->>'forca')::numeric else forca end, brilho = case when d ? 'brilho' then (d->>'brilho')::numeric else brilho end,
    conserto = case when d ? 'conserto' then (d->>'conserto')::boolean else conserto end where id = p;
end $$;

-- Depois que tudo subiu: gasta 1 credito e entra na fila
create or replace function public.enviar_prato(u uuid, p uuid, n_partes int, foto boolean, modo_envio text) returns void language plpgsql set search_path = '' as $$
declare x public.pratos := public.prato_de(u, p);
begin
  if x.estado not in ('enviando', 'falhou') then raise exception 'Este prato já está sendo montado.'; end if;
  if modo_envio = 'fotos' then if n_partes not between 20 and 150 then raise exception 'Envie de 20 a 150 fotos.'; end if;
  elsif modo_envio = 'video' then if n_partes not between 1 and 12 then raise exception 'Envie o vídeo de novo.'; end if;
  else raise exception 'Envie vídeo ou fotos.'; end if;
  update public.restaurantes set creditos = creditos - 1 where id = x.restaurante and creditos > 0;
  if not found then raise exception 'Sem créditos para montar pratos. Peça a liberação ao administrador.'; end if;
  update public.pratos set estado = 'na fila', erro = null, tarefa = null, partes = n_partes, tem_foto = foto, modo = modo_envio where id = p;
end $$;

create or replace function public.publicar_prato(u uuid, p uuid, no_ar boolean) returns void language plpgsql set search_path = '' as $$
declare x public.pratos := public.prato_de(u, p);
begin
  if no_ar and x.modelo is null then raise exception 'Espere o prato ficar pronto.'; end if;
  update public.pratos set publicado = no_ar where id = p;
  if no_ar and x.substitui is not null then
    -- se o antigo ja ocupava o lugar de outro prato, o novo herda esse lugar
    update public.pratos n set substitui = coalesce(v.substitui, n.substitui) from public.pratos v where n.id = p and v.restaurante = x.restaurante and v.id::text = x.substitui;
    update public.pratos set publicado = false where restaurante = x.restaurante and id::text = x.substitui and id <> p;
  end if;
end $$;

create or replace function public.apagar_prato(u uuid, p uuid, so_envio boolean) returns void language plpgsql set search_path = '' as $$
declare x public.pratos := public.prato_de(u, p);
begin delete from public.pratos where id = p and (not so_envio or estado = 'enviando'); end $$;

-- Cardapio publico: so o que esta no ar, so com as colunas que o cliente precisa
create or replace view public.cardapio with (security_invoker = on) as
  select p.id, r.slug, r.nome as restaurante, p.nome, p.preco, p.descricao, p.largura, p.substitui, p.capa, p.modelo, p.iphone, p.luz, p.versao, p.criado
  from public.pratos p join public.restaurantes r on r.id = p.restaurante where p.publicado and p.modelo is not null;
-- Teste no celular antes de publicar: so abre com o codigo do prato
create or replace function public.prova(p uuid) returns table (id uuid, nome text, preco text, descricao text, largura numeric, capa text, modelo text, iphone text, luz text, versao int) language sql stable set search_path = '' as
$$ select id, nome, preco, descricao, largura, capa, modelo, iphone, luz, versao from public.pratos where pratos.id = p and modelo is not null $$;

-- Montador: marca a falha e devolve o credito se nada foi gasto no KIRI. Repetir o pedido nao devolve duas vezes
create or replace function public.falhar_prato(p uuid, motivo text) returns void language plpgsql set search_path = '' as $$
declare x public.pratos;
begin
  select * into x from public.pratos where id = p for update;
  if x.id is null or x.estado in ('falhou', 'pronto', 'enviando') then return; end if;
  if x.tarefa is null and x.estado in ('na fila', 'conferindo') then update public.restaurantes set creditos = creditos + 1 where id = x.restaurante; end if;
  update public.pratos set estado = 'falhou', erro = left(motivo, 300) where id = p;
end $$;
create table if not exists public.limites (chave text primary key, n int not null, fim timestamptz not null);
-- Envios abandonados ha mais de 1 dia saem sozinhos
create or replace function public.limpar_abandonados() returns void language sql set search_path = '' as
$$ delete from public.pratos where estado = 'enviando' and criado < now() - interval '1 day'; delete from public.limites where fim < now() $$;

-- Limite de pedidos por pessoa ou por internet (guardada embaralhada, nunca o numero real)
create or replace function public.pode(c text, maximo int, segundos int) returns boolean language sql set search_path = '' as $$
  insert into public.limites as l values (c, 1, now() + make_interval(secs => segundos))
  on conflict (chave) do update set n = case when l.fim < now() then 1 else l.n + 1 end, fim = case when l.fim < now() then excluded.fim else l.fim end returning n <= maximo $$;

create or replace function public.ao_mudar_prato() returns trigger language plpgsql set search_path = '' as $$
begin
  new.atualizado := now();
  if new.modelo is not null and (new.largura, new.giros, new.espelhar, new.forca, new.brilho, new.conserto) is distinct from (old.largura, old.giros, old.espelhar, old.forca, old.brilho, old.conserto) then new.refazer := true; end if;
  return new;
end $$;
create or replace trigger ao_mudar before update on public.pratos for each row execute function public.ao_mudar_prato();
create or replace function public.ao_apagar_prato() returns trigger language plpgsql set search_path = '' as
$$ begin insert into public.lixo values (old.id, old.restaurante, old.versao, old.partes) on conflict do nothing; return old; end $$;
create or replace trigger ao_apagar after delete on public.pratos for each row execute function public.ao_apagar_prato();

-- ---------- quem pode o que: so a API (service_role) ----------
alter table public.restaurantes enable row level security; alter table public.membros enable row level security; alter table public.pratos enable row level security;
alter table public.lixo enable row level security; alter table public.limites enable row level security;
revoke all on public.restaurantes, public.membros, public.pratos, public.lixo, public.limites, public.cardapio from public, anon, authenticated;
grant select, insert, update, delete on public.restaurantes, public.membros, public.pratos, public.lixo, public.limites to service_role; grant select on public.cardapio to service_role;
do $$ declare f regprocedure; begin
  for f in select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname in ('prato_de','meus_restaurantes','criar_restaurante','meus_pratos','criar_prato','pasta_envio','mudar_prato','enviar_prato','publicar_prato','apagar_prato','prova','falhar_prato','limpar_abandonados','pode','ao_mudar_prato','ao_apagar_prato')
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); execute format('grant execute on function %s to service_role', f); end loop;
end $$;
-- tabela ou funcao criada no futuro tambem ja nasce fechada
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- ---------- arquivos: sem regra de acesso, so entra com link temporario dado pela API ----------
insert into storage.buckets (id, name, public, file_size_limit) values ('videos', 'videos', false, 50000000), ('brutos', 'brutos', false, 50000000), ('modelos', 'modelos', true, 50000000)
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit;
