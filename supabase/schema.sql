-- ============================================================
-- 民宿物资盘点助手 - Supabase 云端实时同步建表脚本
-- 使用方法：打开 Supabase 控制台 -> SQL Editor -> 粘贴并 Run 即可
-- ============================================================

-- 1. 物资总台账表
create table if not exists public.homestay_items (
  id text primary key,
  workspace_id text not null default 'default',
  name text not null,
  category text not null check (category in ('linen', 'consumable', 'equipment')),
  unit text not null default '件',
  clean_qty integer not null default 0,
  dirty_qty integer not null default 0,
  washing_qty integer not null default 0,
  damaged_qty integer not null default 0,
  min_stock integer not null default 0,
  track_in_rooms boolean not null default true,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

-- 2. 客房房间表
create table if not exists public.homestay_rooms (
  id text primary key,
  workspace_id text not null default 'default',
  room_number text not null,
  floor text not null default '1楼',
  room_type text not null default '标准间',
  status text not null default 'vacant_clean' check (status in ('occupied', 'vacant_clean', 'vacant_dirty', 'maintenance')),
  notes text not null default '',
  updated_at timestamptz not null default now()
);

-- 3. 房间物资明细表（关联房间号与物资总数）
create table if not exists public.homestay_room_stocks (
  id text primary key,
  workspace_id text not null default 'default',
  room_id text not null,
  item_id text not null,
  standard_qty integer not null default 0,
  current_qty integer not null default 0,
  condition text not null default 'good' check (condition in ('good', 'needs_replace', 'missing')),
  updated_at timestamptz not null default now()
);

-- 4. 变更流水日志表
create table if not exists public.homestay_logs (
  id text primary key,
  workspace_id text not null default 'default',
  item_id text,
  item_name text not null,
  room_id text,
  room_number text,
  action text not null,
  delta_summary text not null,
  operator text not null default '店长',
  note text not null default '',
  created_at timestamptz not null default now()
);

-- 5. 盘点历史记录表
create table if not exists public.homestay_stocktakes (
  id text primary key,
  workspace_id text not null default 'default',
  title text not null,
  operator text not null default '店长',
  total_checked integer not null default 0,
  diff_count integer not null default 0,
  details jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 索引加速（按门店 workspace_id 查询）
create index if not exists idx_homestay_items_ws on public.homestay_items(workspace_id);
create index if not exists idx_homestay_rooms_ws on public.homestay_rooms(workspace_id);
create index if not exists idx_homestay_room_stocks_ws on public.homestay_room_stocks(workspace_id);
create index if not exists idx_homestay_logs_ws on public.homestay_logs(workspace_id, created_at desc);
create index if not exists idx_homestay_stocktakes_ws on public.homestay_stocktakes(workspace_id, created_at desc);

-- 开启 RLS 并允许匿名客户端凭门店码读写（民宿内部使用）
alter table public.homestay_items enable row level security;
alter table public.homestay_rooms enable row level security;
alter table public.homestay_room_stocks enable row level security;
alter table public.homestay_logs enable row level security;
alter table public.homestay_stocktakes enable row level security;

drop policy if exists "allow_all_items" on public.homestay_items;
create policy "allow_all_items" on public.homestay_items for all using (true) with check (true);

drop policy if exists "allow_all_rooms" on public.homestay_rooms;
create policy "allow_all_rooms" on public.homestay_rooms for all using (true) with check (true);

drop policy if exists "allow_all_room_stocks" on public.homestay_room_stocks;
create policy "allow_all_room_stocks" on public.homestay_room_stocks for all using (true) with check (true);

drop policy if exists "allow_all_logs" on public.homestay_logs;
create policy "allow_all_logs" on public.homestay_logs for all using (true) with check (true);

drop policy if exists "allow_all_stocktakes" on public.homestay_stocktakes;
create policy "allow_all_stocktakes" on public.homestay_stocktakes for all using (true) with check (true);

-- 开启 Supabase Realtime 多手机实时推送
alter publication supabase_realtime add table public.homestay_items;
alter publication supabase_realtime add table public.homestay_rooms;
alter publication supabase_realtime add table public.homestay_room_stocks;
alter publication supabase_realtime add table public.homestay_logs;
alter publication supabase_realtime add table public.homestay_stocktakes;
