import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AppDataSnapshot,
  AppSettings,
  InventoryItem,
  InventoryLog,
  PendingMutation,
  Room,
  RoomStock,
  StocktakeRecord,
} from '../types';

export interface ShareConfigPayload {
  homestayName: string;
  workspaceId: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const SHARE_PREFIX = 'HOMESTAY-SYNC:';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function isCloudConfigured(settings: Pick<AppSettings, 'supabaseUrl' | 'supabaseAnonKey'>): boolean {
  return Boolean(settings.supabaseUrl.trim() && settings.supabaseAnonKey.trim());
}

export function getSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (!cleanUrl || !cleanKey) return null;

  const cacheId = `${cleanUrl}::${cleanKey}`;
  if (cachedClient && cachedKey === cacheId) {
    return cachedClient;
  }

  cachedClient = createClient(cleanUrl, cleanKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    realtime: {
      params: {
        eventsPerSecond: 5,
      },
    },
  });
  cachedKey = cacheId;
  return cachedClient;
}

export async function testCloudConnection(url: string, anonKey: string): Promise<{ ok: boolean; message: string }> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) {
    return { ok: false, message: '请填写完整的 Supabase URL 和 Anon Key' };
  }

  const { error } = await client.from('homestay_items').select('id').limit(1);
  if (error) {
    if (error.message.includes('relation') || error.code === '42P01') {
      return { ok: false, message: '已连上 Supabase，但尚未执行建表 SQL（请复制下方 SQL 到 Supabase SQL Editor 运行）' };
    }
    return { ok: false, message: `连接失败：${error.message}` };
  }
  return { ok: true, message: '云端数据库连接正常，实时同步可用' };
}

export async function pullWorkspaceSnapshot(
  url: string,
  anonKey: string,
  workspaceId: string
): Promise<AppDataSnapshot> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) throw new Error('未配置云端同步');

  const [itemsRes, roomsRes, stocksRes, logsRes, stocktakesRes] = await Promise.all([
    client.from('homestay_items').select('*').eq('workspace_id', workspaceId).order('name'),
    client.from('homestay_rooms').select('*').eq('workspace_id', workspaceId).order('room_number'),
    client.from('homestay_room_stocks').select('*').eq('workspace_id', workspaceId),
    client
      .from('homestay_logs')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(200),
    client
      .from('homestay_stocktakes')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  const firstError = itemsRes.error || roomsRes.error || stocksRes.error || logsRes.error || stocktakesRes.error;
  if (firstError) {
    throw new Error(firstError.message);
  }

  return {
    items: (itemsRes.data ?? []) as InventoryItem[],
    rooms: (roomsRes.data ?? []) as Room[],
    roomStocks: (stocksRes.data ?? []) as RoomStock[],
    logs: (logsRes.data ?? []) as InventoryLog[],
    stocktakes: (stocktakesRes.data ?? []) as StocktakeRecord[],
  };
}

export async function pushPendingMutation(
  url: string,
  anonKey: string,
  mutation: PendingMutation
): Promise<void> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) throw new Error('未配置云端同步');

  if (mutation.op === 'upsert') {
    const { error } = await client.from(mutation.table).upsert(mutation.payload, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  } else {
    const id = String(mutation.payload.id ?? '');
    if (!id) return;
    const { error } = await client.from(mutation.table).delete().eq('id', id);
    if (error) throw new Error(error.message);
  }
}

export async function pushFullWorkspaceSnapshot(
  url: string,
  anonKey: string,
  snapshot: AppDataSnapshot,
  workspaceId: string
): Promise<void> {
  const client = getSupabaseClient(url, anonKey);
  if (!client) throw new Error('未配置云端同步');

  const tagWs = <T extends { workspace_id: string }>(arr: T[]): T[] =>
    arr.map((row) => ({ ...row, workspace_id: workspaceId }));

  if (snapshot.items.length > 0) {
    const { error } = await client.from('homestay_items').upsert(tagWs(snapshot.items), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (snapshot.rooms.length > 0) {
    const { error } = await client.from('homestay_rooms').upsert(tagWs(snapshot.rooms), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (snapshot.roomStocks.length > 0) {
    const { error } = await client.from('homestay_room_stocks').upsert(tagWs(snapshot.roomStocks), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (snapshot.logs.length > 0) {
    const { error } = await client.from('homestay_logs').upsert(tagWs(snapshot.logs.slice(0, 100)), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
  if (snapshot.stocktakes.length > 0) {
    const { error } = await client.from('homestay_stocktakes').upsert(tagWs(snapshot.stocktakes), { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
}

export function subscribeWorkspaceChanges(
  url: string,
  anonKey: string,
  workspaceId: string,
  onChange: () => void
): (() => void) | null {
  const client = getSupabaseClient(url, anonKey);
  if (!client) return null;

  const tables = [
    'homestay_items',
    'homestay_rooms',
    'homestay_room_stocks',
    'homestay_logs',
    'homestay_stocktakes',
  ] as const;

  let channel: RealtimeChannel = client.channel(`homestay-ws-${workspaceId}-${Date.now()}`);
  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        filter: `workspace_id=eq.${workspaceId}`,
      },
      () => {
        onChange();
      }
    );
  }

  channel.subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function encodeShareConfig(payload: ShareConfigPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return SHARE_PREFIX + btoa(binary);
}

export function decodeShareConfig(input: string): ShareConfigPayload {
  const trimmed = input.trim();
  const base64 = trimmed.startsWith(SHARE_PREFIX) ? trimmed.slice(SHARE_PREFIX.length) : trimmed;
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ShareConfigPayload>;

  if (!parsed.supabaseUrl || !parsed.supabaseAnonKey) {
    throw new Error('口令缺少云端地址或密钥');
  }
  return {
    homestayName: parsed.homestayName || '我的民宿',
    workspaceId: parsed.workspaceId || 'default',
    supabaseUrl: parsed.supabaseUrl,
    supabaseAnonKey: parsed.supabaseAnonKey,
  };
}
