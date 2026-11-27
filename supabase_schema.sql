-- ============================================================
--  합동 비서실 (Joint Office) — Supabase 스키마
--  Supabase Dashboard → SQL Editor 에 전체 붙여넣고 RUN 하세요.
--  여러 번 실행해도 안전합니다(idempotent).
-- ============================================================

-- ---------- 1. 테이블 ----------
create table if not exists public.office_messages (
  id          bigserial primary key,
  author      text        not null check (char_length(author) between 1 and 80),
  kind        text        not null default '메모' check (kind in ('공지','메모','메시지')),
  body        text        not null check (char_length(body) between 1 and 4000),
  created_at  timestamptz not null default now()
);

create table if not exists public.office_agendas (
  id          bigserial primary key,
  title       text        not null check (char_length(title) between 1 and 200),
  note        text,
  created_by  text        not null check (char_length(created_by) between 1 and 80),
  created_at  timestamptz not null default now()
);

create table if not exists public.office_options (
  id          bigserial primary key,
  agenda_id   bigint      not null references public.office_agendas(id) on delete cascade,
  label       text        not null check (char_length(label) between 1 and 120),
  position    int         not null default 0
);

create table if not exists public.office_votes (
  id          bigserial primary key,
  option_id   bigint      not null references public.office_options(id) on delete cascade,
  voter       text        not null check (char_length(voter) between 1 and 80),
  choice      text        not null check (choice in ('참석','불참','보류')),
  created_at  timestamptz not null default now(),
  unique (option_id, voter)
);

create index if not exists office_messages_created_idx on public.office_messages (created_at desc);
create index if not exists office_agendas_created_idx  on public.office_agendas  (created_at desc);
create index if not exists office_options_agenda_idx   on public.office_options  (agenda_id, position);
create index if not exists office_votes_option_idx     on public.office_votes    (option_id);

-- ---------- 2. RLS (익명 공개 보드: anon 읽기/쓰기 허용) ----------
alter table public.office_messages enable row level security;
alter table public.office_agendas  enable row level security;
alter table public.office_options  enable row level security;
alter table public.office_votes    enable row level security;

drop policy if exists "office_messages read"   on public.office_messages;
drop policy if exists "office_messages write"  on public.office_messages;
drop policy if exists "office_messages update" on public.office_messages;
drop policy if exists "office_messages delete" on public.office_messages;
create policy "office_messages read"   on public.office_messages for select to anon, authenticated using (true);
create policy "office_messages write"  on public.office_messages for insert to anon, authenticated with check (true);
create policy "office_messages update" on public.office_messages for update to anon, authenticated using (true) with check (true);
create policy "office_messages delete" on public.office_messages for delete to anon, authenticated using (true);

drop policy if exists "office_agendas read"   on public.office_agendas;
drop policy if exists "office_agendas write"  on public.office_agendas;
drop policy if exists "office_agendas update" on public.office_agendas;
drop policy if exists "office_agendas delete" on public.office_agendas;
create policy "office_agendas read"   on public.office_agendas for select to anon, authenticated using (true);
create policy "office_agendas write"  on public.office_agendas for insert to anon, authenticated with check (true);
create policy "office_agendas update" on public.office_agendas for update to anon, authenticated using (true) with check (true);
create policy "office_agendas delete" on public.office_agendas for delete to anon, authenticated using (true);

drop policy if exists "office_options read"   on public.office_options;
drop policy if exists "office_options write"  on public.office_options;
drop policy if exists "office_options update" on public.office_options;
drop policy if exists "office_options delete" on public.office_options;
create policy "office_options read"   on public.office_options for select to anon, authenticated using (true);
create policy "office_options write"  on public.office_options for insert to anon, authenticated with check (true);
create policy "office_options update" on public.office_options for update to anon, authenticated using (true) with check (true);
create policy "office_options delete" on public.office_options for delete to anon, authenticated using (true);

drop policy if exists "office_votes read"   on public.office_votes;
drop policy if exists "office_votes write"  on public.office_votes;
drop policy if exists "office_votes update" on public.office_votes;
drop policy if exists "office_votes delete" on public.office_votes;
create policy "office_votes read"   on public.office_votes for select to anon, authenticated using (true);
create policy "office_votes write"  on public.office_votes for insert to anon, authenticated with check (true);
create policy "office_votes update" on public.office_votes for update to anon, authenticated using (true) with check (true);
create policy "office_votes delete" on public.office_votes for delete to anon, authenticated using (true);

-- ---------- 3. Realtime 발행 활성화 ----------
-- 이미 추가된 테이블은 건너뜁니다(재실행 안전).
do $$
declare
  t text;
begin
  foreach t in array array['office_messages','office_agendas','office_options','office_votes']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 삭제/수정 이벤트에 이전 값 전체를 전달 (DELETE 실시간 반영)
alter table public.office_messages replica identity full;
alter table public.office_agendas  replica identity full;
alter table public.office_options  replica identity full;
alter table public.office_votes    replica identity full;

-- ---------- 4. 확인 ----------
select 'office_messages' as table_name, count(*) from public.office_messages
union all select 'office_agendas', count(*) from public.office_agendas
union all select 'office_options', count(*) from public.office_options
union all select 'office_votes', count(*) from public.office_votes;
