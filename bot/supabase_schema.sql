-- ============================================================================
-- [선봉 3포대 스마트 보드] Supabase PostgreSQL 스키마 및 RLS 보안 규칙
-- (.env 에서 VITE_DATA_PROVIDER=supabase 전환 시 SQL Editor에 붙여넣어 실행)
-- ============================================================================

-- 1. 간부 명단 및 권한 매핑 (개인정보 최소화 원칙: 이메일 식별자, 직책/계급/표시명, 권한만 유지)
create table if not exists public.members (
  id text primary key,
  email text unique not null,
  rank text not null,
  position text not null,
  name text not null,
  role text not null default 'member' check (role in ('owner', 'sub_admin', 'member')),
  permissions jsonb default '{}'::jsonb,
  sort_order integer not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. 일정 레이어(카테고리) 마스터 설정
create table if not exists public.layers (
  id text primary key,
  name text not null,
  color_hex text not null,
  dot_emoji text not null default '🟢',
  description text not null default '',
  counts_as_absence boolean not null default false,
  is_unit_common boolean not null default false,
  sort_order integer not null default 1
);

-- 3. 주간 일정 항목
create table if not exists public.schedules (
  id text primary key,
  member_id text not null,
  date date not null,
  end_date date,
  layer_id text not null references public.layers(id) on delete cascade,
  title text not null,
  time_note text,
  is_absence_override boolean,
  created_by text not null,
  created_at timestamptz not null default now()
);

-- 4. 종합(취합/체크/정산) 항목
create table if not exists public.polls (
  id text primary key,
  title text not null,
  description text,
  format text not null check (format in ('check', 'input_settlement')),
  deadline timestamptz not null,
  require_settlement boolean default false,
  account_info text,
  input_placeholder text,
  auto_remind_30min boolean default true,
  is_archived boolean default false,
  responses jsonb not null default '{}'::jsonb,
  created_by text not null,
  created_at timestamptz not null default now()
);

-- 5. 공기계 카톡봇 독촉 메시지 발송 큐 (메신저봇R 폴링용)
create table if not exists public.reminder_queue (
  id text primary key,
  poll_id text not null,
  poll_title text not null,
  target_room text not null,
  incomplete_names jsonb not null default '[]'::jsonb,
  message text not null,
  trigger_type text not null default 'manual',
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

-- 6. 공기계 카톡봇 생존 신호 (Heartbeat)
create table if not exists public.bot_status (
  id text primary key default 'main',
  last_ping timestamptz,
  device_name text not null default '선봉3포대-와이파이공기계-01',
  target_room text not null default '선봉 3포대 간부방',
  poll_interval_sec integer not null default 180
);

insert into public.bot_status (id) values ('main') on conflict (id) do nothing;

-- ============================================================================
-- RLS (Row Level Security): 비로그인 방문자 데이터 조회 원천 차단 (명세서 3.2 & 5.3)
-- ============================================================================
alter table public.members enable row level security;
alter table public.layers enable row level security;
alter table public.schedules enable row level security;
alter table public.polls enable row level security;
alter table public.reminder_queue enable row level security;
alter table public.bot_status enable row level security;

-- 등록된 간부 이메일로 Google 로그인한 사용자만 조회 허용
create policy "Registered members can read board" on public.members
  for select to authenticated
  using (exists (select 1 from public.members m where m.email = auth.jwt() ->> 'email' and m.is_active = true));

create policy "Registered members can read layers" on public.layers
  for select to authenticated
  using (exists (select 1 from public.members m where m.email = auth.jwt() ->> 'email' and m.is_active = true));

create policy "Registered members can read schedules" on public.schedules
  for select to authenticated
  using (exists (select 1 from public.members m where m.email = auth.jwt() ->> 'email' and m.is_active = true));

create policy "Registered members can read and respond polls" on public.polls
  for all to authenticated
  using (exists (select 1 from public.members m where m.email = auth.jwt() ->> 'email' and m.is_active = true));
