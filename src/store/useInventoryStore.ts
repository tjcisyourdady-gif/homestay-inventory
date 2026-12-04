import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createDefaultData } from '../data/defaults';
import {
  isCloudConfigured,
  pullWorkspaceSnapshot,
  pushFullWorkspaceSnapshot,
  pushPendingMutation,
  subscribeWorkspaceChanges,
} from '../lib/supabaseSync';
import { getDefaultGithubRepo } from '../lib/updater';
import type {
  AppDataSnapshot,
  AppSettings,
  ComputedItemStats,
  InventoryItem,
  InventoryLog,
  ItemCategory,
  LogAction,
  PendingMutation,
  Room,
  RoomStatus,
  RoomStock,
  RoomStockCondition,
  StocktakeDetailItem,
  StocktakeRecord,
  SyncStatus,
} from '../types';

export type TransferAction =
  | 'restock'
  | 'send_wash_from_dirty'
  | 'send_wash_from_clean'
  | 'return_wash'
  | 'damage_from_clean'
  | 'damage_from_dirty'
  | 'damage_from_washing'
  | 'mark_dirty';

export interface ActionResult {
  ok: boolean;
  message: string;
}

const SETTINGS_KEY = 'homestay_inventory_settings_v1';
const DATA_KEY_PREFIX = 'homestay_inventory_data_v1_';
const QUEUE_KEY_PREFIX = 'homestay_inventory_queue_v1_';

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadSettings(): AppSettings {
  const envUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  const envWs = import.meta.env.VITE_DEFAULT_WORKSPACE || 'default';

  const fallback: AppSettings = {
    operatorName: '店长',
    workspaceId: envWs,
    homestayName: '云栖民宿',
    supabaseUrl: envUrl,
    supabaseAnonKey: envKey,
    autoCheckUpdate: true,
    useChinaMirror: true,
    githubRepo: getDefaultGithubRepo(),
  };

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...fallback,
      ...saved,
      supabaseUrl: saved.supabaseUrl ?? envUrl,
      supabaseAnonKey: saved.supabaseAnonKey ?? envKey,
      githubRepo: saved.githubRepo || getDefaultGithubRepo(),
    };
  } catch {
    return fallback;
  }
}

function loadLocalData(workspaceId: string): AppDataSnapshot {
  try {
    const raw = localStorage.getItem(DATA_KEY_PREFIX + workspaceId);
    if (raw) {
      const parsed = JSON.parse(raw) as AppDataSnapshot;
      if (Array.isArray(parsed.items) && Array.isArray(parsed.rooms)) {
        return {
          items: parsed.items,
          rooms: parsed.rooms,
          roomStocks: Array.isArray(parsed.roomStocks) ? parsed.roomStocks : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          stocktakes: Array.isArray(parsed.stocktakes) ? parsed.stocktakes : [],
        };
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  const initial = createDefaultData(workspaceId);
  localStorage.setItem(DATA_KEY_PREFIX + workspaceId, JSON.stringify(initial));
  return initial;
}

function loadQueue(workspaceId: string): PendingMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY_PREFIX + workspaceId);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PendingMutation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function useInventoryStore() {
  const [settings, setSettingsState] = useState<AppSettings>(() => loadSettings());
  const [data, setData] = useState<AppDataSnapshot>(() => loadLocalData(loadSettings().workspaceId));
  const [pendingQueue, setPendingQueue] = useState<PendingMutation[]>(() => loadQueue(loadSettings().workspaceId));
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    isCloudConfigured(loadSettings()) ? 'connecting' : 'local'
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const dataRef = useRef(data);
  dataRef.current = data;
  const queueRef = useRef(pendingQueue);
  queueRef.current = pendingQueue;

  // Persist local snapshot
  useEffect(() => {
    try {
      localStorage.setItem(DATA_KEY_PREFIX + settings.workspaceId, JSON.stringify(data));
    } catch {
      // storage quota error ignored
    }
  }, [data, settings.workspaceId]);

  useEffect(() => {
    try {
      localStorage.setItem(QUEUE_KEY_PREFIX + settings.workspaceId, JSON.stringify(pendingQueue));
    } catch {
      // ignore
    }
  }, [pendingQueue, settings.workspaceId]);

  const flushQueue = useCallback(async (overrideSettings?: AppSettings) => {
    const s = overrideSettings ?? settingsRef.current;
    if (!isCloudConfigured(s)) return;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }

    const currentQueue = [...queueRef.current];
    if (currentQueue.length === 0) return;

    setSyncStatus('syncing');
    const remaining: PendingMutation[] = [];

    for (let i = 0; i < currentQueue.length; i++) {
      const m = currentQueue[i];
      try {
        await pushPendingMutation(s.supabaseUrl, s.supabaseAnonKey, m);
      } catch (err) {
        remaining.push(...currentQueue.slice(i));
        setSyncError(err instanceof Error ? err.message : '同步写入失败');
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
        setPendingQueue(remaining);
        return;
      }
    }

    setPendingQueue([]);
    setSyncError(null);
    setSyncStatus('synced');
    setLastSyncedAt(new Date().toISOString());
  }, []);

  const syncFromCloud = useCallback(
    async (overrideSettings?: AppSettings) => {
      const s = overrideSettings ?? settingsRef.current;
      if (!isCloudConfigured(s)) {
        setSyncStatus('local');
        setSyncError(null);
        return;
      }
      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }

      setSyncStatus('syncing');
      try {
        if (queueRef.current.length > 0) {
          await flushQueue(s);
        }
        const remote = await pullWorkspaceSnapshot(s.supabaseUrl, s.supabaseAnonKey, s.workspaceId);
        // If remote workspace is completely empty, initialize it with local data once
        const remoteEmpty = remote.items.length === 0 && remote.rooms.length === 0 && remote.logs.length === 0;
        if (remoteEmpty && (dataRef.current.items.length > 0 || dataRef.current.rooms.length > 0)) {
          await pushFullWorkspaceSnapshot(s.supabaseUrl, s.supabaseAnonKey, dataRef.current, s.workspaceId);
        } else {
          setData(remote);
        }
        setSyncError(null);
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : '云端拉取失败');
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
      }
    },
    [flushQueue]
  );

  // Switch workspace / cloud config effect + Realtime subscription
  useEffect(() => {
    setData(loadLocalData(settings.workspaceId));
    setPendingQueue(loadQueue(settings.workspaceId));

    if (!isCloudConfigured(settings)) {
      setSyncStatus('local');
      setSyncError(null);
      return;
    }

    void syncFromCloud(settings);

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeWorkspaceChanges(
      settings.supabaseUrl,
      settings.supabaseAnonKey,
      settings.workspaceId,
      () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          void syncFromCloud(settingsRef.current);
        }, 450);
      }
    );

    const handleOnline = () => {
      void syncFromCloud(settingsRef.current);
    };
    const handleOffline = () => {
      setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (unsubscribe) unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [settings.supabaseUrl, settings.supabaseAnonKey, settings.workspaceId, syncFromCloud]);

  const enqueueMutations = useCallback(
    (mutations: Omit<PendingMutation, 'id' | 'createdAt'>[]) => {
      if (!isCloudConfigured(settingsRef.current)) return;
      const now = new Date().toISOString();
      const wrapped: PendingMutation[] = mutations.map((m) => ({
        ...m,
        id: uid('mut'),
        createdAt: now,
      }));
      setPendingQueue((prev) => {
        const next = [...prev, ...wrapped];
        queueRef.current = next;
        return next;
      });
      setTimeout(() => {
        void flushQueue();
      }, 60);
    },
    [flushQueue]
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettingsState((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const pushLocalToCloud = useCallback(async () => {
    const s = settingsRef.current;
    if (!isCloudConfigured(s)) throw new Error('尚未配置 Supabase 云端同步');
    setSyncStatus('syncing');
    try {
      await pushFullWorkspaceSnapshot(s.supabaseUrl, s.supabaseAnonKey, dataRef.current, s.workspaceId);
      setPendingQueue([]);
      setSyncError(null);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '上传失败');
      setSyncStatus('error');
      throw err;
    }
  }, []);

  const createLog = useCallback(
    (
      action: LogAction,
      itemName: string,
      deltaSummary: string,
      opts?: { itemId?: string | null; roomId?: string | null; roomNumber?: string | null; note?: string }
    ): InventoryLog => ({
      id: uid('log'),
      workspace_id: settingsRef.current.workspaceId,
      item_id: opts?.itemId ?? null,
      item_name: itemName,
      room_id: opts?.roomId ?? null,
      room_number: opts?.roomNumber ?? null,
      action,
      delta_summary: deltaSummary,
      operator: settingsRef.current.operatorName || '店长',
      note: opts?.note ?? '',
      created_at: new Date().toISOString(),
    }),
    []
  );

  // Computed item stats map (Rooms -> Total Inventory real-time linkage)
  const itemStatsMap = useMemo(() => {
    const map = new Map<string, ComputedItemStats>();
    for (const item of data.items) {
      const stocks = data.roomStocks.filter((s) => s.item_id === item.id);
      const inRoomQty = stocks.reduce((sum, s) => sum + s.current_qty, 0);
      const roomCount = stocks.filter((s) => s.current_qty > 0).length;
      const usableTotal = item.clean_qty + inRoomQty + item.dirty_qty + item.washing_qty;
      const grandTotal = usableTotal + item.damaged_qty;
      const isLowStock = item.clean_qty < item.min_stock;
      const shortage = Math.max(0, item.min_stock - item.clean_qty);
      map.set(item.id, { inRoomQty, roomCount, usableTotal, grandTotal, isLowStock, shortage });
    }
    return map;
  }, [data.items, data.roomStocks]);

  const getItemStats = useCallback(
    (itemId: string): ComputedItemStats =>
      itemStatsMap.get(itemId) ?? {
        inRoomQty: 0,
        roomCount: 0,
        usableTotal: 0,
        grandTotal: 0,
        isLowStock: false,
        shortage: 0,
      },
    [itemStatsMap]
  );

  // ---------------- Item CRUD & Status Flow ----------------
  const addItem = useCallback(
    (input: {
      name: string;
      category: ItemCategory;
      unit: string;
      clean_qty: number;
      dirty_qty: number;
      washing_qty: number;
      damaged_qty: number;
      min_stock: number;
      track_in_rooms: boolean;
      notes: string;
    }) => {
      const now = new Date().toISOString();
      const item: InventoryItem = {
        id: uid('item'),
        workspace_id: settingsRef.current.workspaceId,
        ...input,
        dirty_qty: input.category === 'linen' ? input.dirty_qty : 0,
        washing_qty: input.category === 'linen' ? input.washing_qty : 0,
        updated_at: now,
      };
      const log = createLog('restock', item.name, `新增物资，初始干净库存 +${item.clean_qty}${item.unit}`, {
        itemId: item.id,
        note: item.notes,
      });

      setData((prev) => ({
        ...prev,
        items: [...prev.items, item],
        logs: [log, ...prev.logs].slice(0, 300),
      }));
      enqueueMutations([
        { table: 'homestay_items', op: 'upsert', payload: item as unknown as Record<string, unknown> },
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);
      return item;
    },
    [createLog, enqueueMutations]
  );

  const updateItem = useCallback(
    (itemId: string, patch: Partial<Omit<InventoryItem, 'id' | 'workspace_id'>>, note = '') => {
      const existing = dataRef.current.items.find((i) => i.id === itemId);
      if (!existing) return;
      const nextCategory = patch.category ?? existing.category;
      const updated: InventoryItem = {
        ...existing,
        ...patch,
        dirty_qty: nextCategory === 'linen' ? (patch.dirty_qty ?? existing.dirty_qty) : 0,
        washing_qty: nextCategory === 'linen' ? (patch.washing_qty ?? existing.washing_qty) : 0,
        updated_at: new Date().toISOString(),
      };

      const diffs: string[] = [];
      if (patch.clean_qty !== undefined && patch.clean_qty !== existing.clean_qty) {
        diffs.push(`干净 ${existing.clean_qty}→${patch.clean_qty}`);
      }
      if (patch.dirty_qty !== undefined && patch.dirty_qty !== existing.dirty_qty) {
        diffs.push(`待洗 ${existing.dirty_qty}→${patch.dirty_qty}`);
      }
      if (patch.washing_qty !== undefined && patch.washing_qty !== existing.washing_qty) {
        diffs.push(`送洗 ${existing.washing_qty}→${patch.washing_qty}`);
      }
      if (patch.damaged_qty !== undefined && patch.damaged_qty !== existing.damaged_qty) {
        diffs.push(`报损 ${existing.damaged_qty}→${patch.damaged_qty}`);
      }
      const summary = diffs.length > 0 ? diffs.join('，') : '更新物资属性';
      const log = createLog('manual_edit', updated.name, summary, { itemId: updated.id, note });

      setData((prev) => ({
        ...prev,
        items: prev.items.map((i) => (i.id === itemId ? updated : i)),
        logs: [log, ...prev.logs].slice(0, 300),
      }));
      enqueueMutations([
        { table: 'homestay_items', op: 'upsert', payload: updated as unknown as Record<string, unknown> },
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);
    },
    [createLog, enqueueMutations]
  );

  const deleteItem = useCallback(
    (itemId: string) => {
      const existing = dataRef.current.items.find((i) => i.id === itemId);
      if (!existing) return;
      const relatedStocks = dataRef.current.roomStocks.filter((s) => s.item_id === itemId);
      const log = createLog('manual_edit', existing.name, '删除物资及对应房间记录', { itemId: null });

      setData((prev) => ({
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
        roomStocks: prev.roomStocks.filter((s) => s.item_id !== itemId),
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      enqueueMutations([
        { table: 'homestay_items', op: 'delete', payload: { id: itemId } },
        ...relatedStocks.map((s) => ({
          table: 'homestay_room_stocks' as const,
          op: 'delete' as const,
          payload: { id: s.id },
        })),
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);
    },
    [createLog, enqueueMutations]
  );

  const transferItemStatus = useCallback(
    (itemId: string, action: TransferAction, qty: number, note = ''): ActionResult => {
      const item = dataRef.current.items.find((i) => i.id === itemId);
      if (!item) return { ok: false, message: '未找到该物资' };
      if (!Number.isInteger(qty) || qty <= 0) return { ok: false, message: '请输入大于 0 的整数数量' };

      const updated: InventoryItem = { ...item, updated_at: new Date().toISOString() };
      let logAction: LogAction = 'manual_edit';
      let summary = '';

      switch (action) {
        case 'restock':
          updated.clean_qty += qty;
          logAction = 'restock';
          summary = `采购/补充入库：可用库存 +${qty}${item.unit}`;
          break;
        case 'mark_dirty': {
          if (item.category !== 'linen') {
            return { ok: false, message: '仅布草类物资支持待洗状态' };
          }
          if (qty > updated.clean_qty) {
            return { ok: false, message: `干净库存不足，最多可转待洗 ${updated.clean_qty}${item.unit}` };
          }
          updated.clean_qty -= qty;
          updated.dirty_qty += qty;
          logAction = 'checkout_dirty';
          summary = `干净 -${qty} → 待洗 +${qty}${item.unit}`;
          break;
        }
        case 'send_wash_from_dirty': {
          if (item.category !== 'linen') {
            return { ok: false, message: '仅布草类物资支持送洗' };
          }
          if (qty > updated.dirty_qty) {
            return { ok: false, message: `待洗库存不足，最多可从待洗送洗 ${updated.dirty_qty}${item.unit}` };
          }
          updated.dirty_qty -= qty;
          updated.washing_qty += qty;
          logAction = 'send_wash';
          summary = `送洗登记：待洗 -${qty} → 送洗中 +${qty}${item.unit}`;
          break;
        }
        case 'send_wash_from_clean': {
          if (item.category !== 'linen') {
            return { ok: false, message: '仅布草类物资支持送洗' };
          }
          if (qty > updated.clean_qty) {
            return { ok: false, message: `干净库存不足，最多可从干净送洗 ${updated.clean_qty}${item.unit}` };
          }
          updated.clean_qty -= qty;
          updated.washing_qty += qty;
          logAction = 'send_wash';
          summary = `送洗登记：干净 -${qty} → 送洗中 +${qty}${item.unit}`;
          break;
        }
        case 'return_wash': {
          if (item.category !== 'linen') {
            return { ok: false, message: '仅布草类物资支持洗回入库' };
          }
          if (qty > updated.washing_qty) {
            return { ok: false, message: `送洗中仅剩 ${updated.washing_qty}${item.unit}，不能超额洗回` };
          }
          updated.washing_qty -= qty;
          updated.clean_qty += qty;
          logAction = 'return_wash';
          summary = `洗净入库：送洗中 -${qty} → 干净 +${qty}${item.unit}`;
          break;
        }
        case 'damage_from_clean': {
          if (qty > updated.clean_qty) {
            return { ok: false, message: `可用库存不足，最多可报损 ${updated.clean_qty}${item.unit}` };
          }
          updated.clean_qty -= qty;
          updated.damaged_qty += qty;
          logAction = 'damage';
          summary = `报损：可用库存 -${qty} → 报废 +${qty}${item.unit}`;
          break;
        }
        case 'damage_from_dirty': {
          if (item.category !== 'linen') {
            return { ok: false, message: '仅布草类物资有待洗库存' };
          }
          if (qty > updated.dirty_qty) {
            return { ok: false, message: `待洗库存不足，最多可报损 ${updated.dirty_qty}${item.unit}` };
          }
          updated.dirty_qty -= qty;
          updated.damaged_qty += qty;
          logAction = 'damage';
          summary = `报损：待洗 -${qty} → 报废 +${qty}${item.unit}`;
          break;
        }
        case 'damage_from_washing': {
          if (item.category !== 'linen') {
            return { ok: false, message: '仅布草类物资有送洗中库存' };
          }
          if (qty > updated.washing_qty) {
            return { ok: false, message: `送洗中库存不足，最多可报损 ${updated.washing_qty}${item.unit}` };
          }
          updated.washing_qty -= qty;
          updated.damaged_qty += qty;
          logAction = 'damage';
          summary = `报损：送洗中 -${qty} → 报废 +${qty}${item.unit}`;
          break;
        }
      }

      const log = createLog(logAction, item.name, summary, { itemId: item.id, note });
      setData((prev) => ({
        ...prev,
        items: prev.items.map((i) => (i.id === itemId ? updated : i)),
        logs: [log, ...prev.logs].slice(0, 300),
      }));
      enqueueMutations([
        { table: 'homestay_items', op: 'upsert', payload: updated as unknown as Record<string, unknown> },
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);
      return { ok: true, message: summary };
    },
    [createLog, enqueueMutations]
  );

  // ---------------- Room CRUD & Room-Level Inventory ----------------
  const addRoom = useCallback(
    (input: {
      room_number: string;
      floor: string;
      room_type: string;
      status: RoomStatus;
      notes: string;
      initialStandards?: Record<string, number>;
    }) => {
      const now = new Date().toISOString();
      const ws = settingsRef.current.workspaceId;
      const room: Room = {
        id: uid('room'),
        workspace_id: ws,
        room_number: input.room_number.trim(),
        floor: input.floor.trim() || '1楼',
        room_type: input.room_type.trim() || '标准间',
        status: input.status,
        notes: input.notes.trim(),
        updated_at: now,
      };

      const newStocks: RoomStock[] = [];
      if (input.initialStandards) {
        for (const [itemId, qty] of Object.entries(input.initialStandards)) {
          if (qty > 0) {
            newStocks.push({
              id: `${room.id}__${itemId}`,
              workspace_id: ws,
              room_id: room.id,
              item_id: itemId,
              standard_qty: qty,
              current_qty: qty,
              condition: 'good',
              updated_at: now,
            });
          }
        }
      }

      const log = createLog('room_adjust', `${room.room_number}房`, `新增客房（${room.room_type}）`, {
        roomId: room.id,
        roomNumber: room.room_number,
      });

      setData((prev) => ({
        ...prev,
        rooms: [...prev.rooms, room].sort((a, b) => a.room_number.localeCompare(b.room_number, 'zh-CN', { numeric: true })),
        roomStocks: [...prev.roomStocks, ...newStocks],
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      enqueueMutations([
        { table: 'homestay_rooms', op: 'upsert', payload: room as unknown as Record<string, unknown> },
        ...newStocks.map((s) => ({
          table: 'homestay_room_stocks' as const,
          op: 'upsert' as const,
          payload: s as unknown as Record<string, unknown>,
        })),
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);
      return room;
    },
    [createLog, enqueueMutations]
  );

  const updateRoom = useCallback(
    (roomId: string, patch: Partial<Omit<Room, 'id' | 'workspace_id'>>) => {
      const existing = dataRef.current.rooms.find((r) => r.id === roomId);
      if (!existing) return;
      const updated: Room = { ...existing, ...patch, updated_at: new Date().toISOString() };
      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? updated : r)),
      }));
      enqueueMutations([
        { table: 'homestay_rooms', op: 'upsert', payload: updated as unknown as Record<string, unknown> },
      ]);
    },
    [enqueueMutations]
  );

  const deleteRoom = useCallback(
    (roomId: string) => {
      const room = dataRef.current.rooms.find((r) => r.id === roomId);
      if (!room) return;
      const relatedStocks = dataRef.current.roomStocks.filter((s) => s.room_id === roomId);
      const log = createLog('room_adjust', `${room.room_number}房`, '删除房间及配置记录', {
        roomNumber: room.room_number,
      });

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.filter((r) => r.id !== roomId),
        roomStocks: prev.roomStocks.filter((s) => s.room_id !== roomId),
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      enqueueMutations([
        { table: 'homestay_rooms', op: 'delete', payload: { id: roomId } },
        ...relatedStocks.map((s) => ({
          table: 'homestay_room_stocks' as const,
          op: 'delete' as const,
          payload: { id: s.id },
        })),
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);
    },
    [createLog, enqueueMutations]
  );

  const adjustRoomStock = useCallback(
    (
      roomId: string,
      itemId: string,
      patch: { current_qty?: number; standard_qty?: number; condition?: RoomStockCondition },
      syncMode: 'none' | 'from_clean' | 'to_dirty' | 'to_damaged' = 'none',
      note = ''
    ): ActionResult => {
      const room = dataRef.current.rooms.find((r) => r.id === roomId);
      const item = dataRef.current.items.find((i) => i.id === itemId);
      if (!room || !item) return { ok: false, message: '未找到房间或物资' };

      const stockId = `${roomId}__${itemId}`;
      const existing = dataRef.current.roomStocks.find((s) => s.id === stockId);
      const now = new Date().toISOString();

      const oldQty = existing?.current_qty ?? 0;
      const newQty = Math.max(0, patch.current_qty ?? oldQty);
      const delta = newQty - oldQty;

      if (delta > 0 && syncMode === 'from_clean' && delta > item.clean_qty) {
        return {
          ok: false,
          message: `仓库「${item.name}」可用库存不足（仅剩 ${item.clean_qty}${item.unit}），请先入库或洗回`,
        };
      }

      const updatedStock: RoomStock = {
        id: stockId,
        workspace_id: settingsRef.current.workspaceId,
        room_id: roomId,
        item_id: itemId,
        standard_qty: Math.max(0, patch.standard_qty ?? existing?.standard_qty ?? newQty),
        current_qty: newQty,
        condition: patch.condition ?? existing?.condition ?? 'good',
        updated_at: now,
      };

      let updatedItem: InventoryItem | null = null;
      let summary = `${room.room_number}房 ${oldQty}→${newQty}${item.unit}`;

      if (delta !== 0 && syncMode !== 'none') {
        updatedItem = { ...item, updated_at: now };
        if (syncMode === 'from_clean') {
          if (delta > 0) {
            updatedItem.clean_qty -= delta;
            summary = `${room.room_number}房补货 +${delta}${item.unit}（仓库可用 -${delta}）`;
          } else {
            updatedItem.clean_qty += Math.abs(delta);
            summary = `${room.room_number}房退回 ${Math.abs(delta)}${item.unit}（仓库可用 +${Math.abs(delta)}）`;
          }
        } else if (syncMode === 'to_dirty' && delta < 0) {
          if (item.category === 'linen') {
            updatedItem.dirty_qty += Math.abs(delta);
            summary = `${room.room_number}房收脏 ${Math.abs(delta)}${item.unit}（待洗 +${Math.abs(delta)}）`;
          } else {
            updatedItem = null;
            summary = `${room.room_number}房核减 ${Math.abs(delta)}${item.unit}`;
          }
        } else if (syncMode === 'to_damaged' && delta < 0) {
          updatedItem.damaged_qty += Math.abs(delta);
          summary = `${room.room_number}房报损 ${Math.abs(delta)}${item.unit}（报废 +${Math.abs(delta)}）`;
        }
      } else if (patch.condition && patch.condition !== existing?.condition) {
        const condText = patch.condition === 'good' ? '正常' : patch.condition === 'needs_replace' ? '需更换' : '缺失';
        summary = `${room.room_number}房 状态标为「${condText}」`;
      }

      const log = createLog('room_adjust', item.name, summary, {
        itemId: item.id,
        roomId: room.id,
        roomNumber: room.room_number,
        note,
      });

      setData((prev) => ({
        ...prev,
        items: updatedItem ? prev.items.map((i) => (i.id === itemId ? updatedItem! : i)) : prev.items,
        roomStocks: existing
          ? prev.roomStocks.map((s) => (s.id === stockId ? updatedStock : s))
          : [...prev.roomStocks, updatedStock],
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      const muts: Omit<PendingMutation, 'id' | 'createdAt'>[] = [
        { table: 'homestay_room_stocks', op: 'upsert', payload: updatedStock as unknown as Record<string, unknown> },
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ];
      if (updatedItem) {
        muts.push({ table: 'homestay_items', op: 'upsert', payload: updatedItem as unknown as Record<string, unknown> });
      }
      enqueueMutations(muts);
      return { ok: true, message: summary };
    },
    [createLog, enqueueMutations]
  );

  // One-tap checkout dirty collection for a room
  const checkoutRoomDirty = useCallback(
    (roomId: string) => {
      const room = dataRef.current.rooms.find((r) => r.id === roomId);
      if (!room) return 0;

      const now = new Date().toISOString();
      const itemMap = new Map(dataRef.current.items.map((i) => [i.id, { ...i }]));
      const updatedStocks: RoomStock[] = [];
      const touchedItemIds = new Set<string>();
      const summaryParts: string[] = [];

      for (const stock of dataRef.current.roomStocks) {
        if (stock.room_id !== roomId || stock.current_qty <= 0) continue;
        const item = itemMap.get(stock.item_id);
        if (!item) continue;

        if (item.category === 'linen') {
          const moved = stock.current_qty;
          item.dirty_qty += moved;
          item.updated_at = now;
          touchedItemIds.add(item.id);
          updatedStocks.push({ ...stock, current_qty: 0, updated_at: now });
          summaryParts.push(`${item.name}${moved}${item.unit}→待洗`);
        } else if (item.category === 'consumable') {
          const consumed = stock.current_qty;
          updatedStocks.push({ ...stock, current_qty: 0, updated_at: now });
          summaryParts.push(`${item.name}消耗${consumed}${item.unit}`);
        }
      }

      const updatedRoom: Room = { ...room, status: 'vacant_dirty', updated_at: now };
      const log = createLog(
        'checkout_dirty',
        `${room.room_number}房 退房收脏`,
        summaryParts.length > 0 ? summaryParts.join('，') : '标记房间为待打扫',
        { roomId: room.id, roomNumber: room.room_number }
      );

      const stockUpdateMap = new Map(updatedStocks.map((s) => [s.id, s]));

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? updatedRoom : r)),
        items: prev.items.map((i) => (touchedItemIds.has(i.id) ? itemMap.get(i.id)! : i)),
        roomStocks: prev.roomStocks.map((s) => stockUpdateMap.get(s.id) ?? s),
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      const muts: Omit<PendingMutation, 'id' | 'createdAt'>[] = [
        { table: 'homestay_rooms', op: 'upsert', payload: updatedRoom as unknown as Record<string, unknown> },
        ...Array.from(touchedItemIds).map((id) => ({
          table: 'homestay_items' as const,
          op: 'upsert' as const,
          payload: itemMap.get(id)! as unknown as Record<string, unknown>,
        })),
        ...updatedStocks.map((s) => ({
          table: 'homestay_room_stocks' as const,
          op: 'upsert' as const,
          payload: s as unknown as Record<string, unknown>,
        })),
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ];
      enqueueMutations(muts);
      return updatedStocks.length;
    },
    [createLog, enqueueMutations]
  );

  // One-tap refill room back to standard from clean warehouse stock (strict conservation)
  const refillRoomToStandard = useCallback(
    (roomId: string): { filledCount: number; shortages: string[] } => {
      const room = dataRef.current.rooms.find((r) => r.id === roomId);
      if (!room) return { filledCount: 0, shortages: [] };

      const now = new Date().toISOString();
      const itemMap = new Map(dataRef.current.items.map((i) => [i.id, { ...i }]));
      const updatedStocks: RoomStock[] = [];
      const touchedItemIds = new Set<string>();
      const summaryParts: string[] = [];
      const shortages: string[] = [];

      for (const stock of dataRef.current.roomStocks) {
        if (stock.room_id !== roomId) continue;
        const need = Math.max(0, stock.standard_qty - stock.current_qty);
        if (need <= 0 && stock.condition === 'good') continue;

        const item = itemMap.get(stock.item_id);
        if (!item) continue;

        let moved = 0;
        if (need > 0) {
          moved = Math.min(need, item.clean_qty);
          if (moved > 0) {
            item.clean_qty -= moved;
            item.updated_at = now;
            touchedItemIds.add(item.id);
            summaryParts.push(`${item.name}+${moved}${item.unit}`);
          }
          if (moved < need) {
            shortages.push(`${item.name}缺${need - moved}${item.unit}`);
          }
        }

        updatedStocks.push({
          ...stock,
          current_qty: stock.current_qty + moved,
          condition: moved < need ? stock.condition : 'good',
          updated_at: now,
        });
      }

      const nextStatus: RoomStatus = shortages.length === 0 ? 'vacant_clean' : room.status;
      const updatedRoom: Room = { ...room, status: nextStatus, updated_at: now };
      const log = createLog(
        'room_refill',
        `${room.room_number}房 标配补齐`,
        summaryParts.length > 0
          ? `从仓库领用：${summaryParts.join('，')}${shortages.length > 0 ? `（库存不足：${shortages.join('、')}）` : ''}`
          : shortages.length > 0
            ? `仓库库存不足，未能补齐：${shortages.join('、')}`
            : '确认房间达标并设为空净',
        { roomId: room.id, roomNumber: room.room_number }
      );

      const stockUpdateMap = new Map(updatedStocks.map((s) => [s.id, s]));

      setData((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) => (r.id === roomId ? updatedRoom : r)),
        items: prev.items.map((i) => (touchedItemIds.has(i.id) ? itemMap.get(i.id)! : i)),
        roomStocks: prev.roomStocks.map((s) => stockUpdateMap.get(s.id) ?? s),
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      const muts: Omit<PendingMutation, 'id' | 'createdAt'>[] = [
        { table: 'homestay_rooms', op: 'upsert', payload: updatedRoom as unknown as Record<string, unknown> },
        ...Array.from(touchedItemIds).map((id) => ({
          table: 'homestay_items' as const,
          op: 'upsert' as const,
          payload: itemMap.get(id)! as unknown as Record<string, unknown>,
        })),
        ...updatedStocks.map((s) => ({
          table: 'homestay_room_stocks' as const,
          op: 'upsert' as const,
          payload: s as unknown as Record<string, unknown>,
        })),
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ];
      enqueueMutations(muts);
      return { filledCount: summaryParts.length, shortages };
    },
    [createLog, enqueueMutations]
  );

  // ---------------- Stocktake Commit ----------------
  const commitStocktake = useCallback(
    (
      title: string,
      drafts: Record<string, { clean_qty: number; dirty_qty: number; washing_qty: number }>
    ): StocktakeRecord => {
      const now = new Date().toISOString();
      const details: StocktakeDetailItem[] = [];
      const updatedItems: InventoryItem[] = [];
      let diffCount = 0;

      for (const item of dataRef.current.items) {
        const draft = drafts[item.id];
        if (!draft) continue;
        const stats = itemStatsMap.get(item.id);
        const inRoomQty = stats?.inRoomQty ?? 0;
        const expectedTotal = item.clean_qty + item.dirty_qty + item.washing_qty;
        const actualTotal = draft.clean_qty + draft.dirty_qty + draft.washing_qty;
        const diff = actualTotal - expectedTotal;
        const hasAnyFieldDiff =
          draft.clean_qty !== item.clean_qty ||
          draft.dirty_qty !== item.dirty_qty ||
          draft.washing_qty !== item.washing_qty;

        if (hasAnyFieldDiff) {
          diffCount += 1;
          updatedItems.push({
            ...item,
            clean_qty: draft.clean_qty,
            dirty_qty: draft.dirty_qty,
            washing_qty: draft.washing_qty,
            updated_at: now,
          });
        }

        details.push({
          item_id: item.id,
          item_name: item.name,
          unit: item.unit,
          expected_clean: item.clean_qty,
          actual_clean: draft.clean_qty,
          expected_dirty: item.dirty_qty,
          actual_dirty: draft.dirty_qty,
          expected_washing: item.washing_qty,
          actual_washing: draft.washing_qty,
          in_room_qty: inRoomQty,
          diff_total: diff,
        });
      }

      const record: StocktakeRecord = {
        id: uid('st'),
        workspace_id: settingsRef.current.workspaceId,
        title: title.trim() || `${new Date().toLocaleDateString('zh-CN')} 物资盘点`,
        operator: settingsRef.current.operatorName || '店长',
        total_checked: details.length,
        diff_count: diffCount,
        details,
        created_at: now,
      };

      const log = createLog(
        'stocktake',
        record.title,
        `盘点 ${details.length} 项物资，平账调整 ${diffCount} 项`,
        {}
      );

      const updatedMap = new Map(updatedItems.map((i) => [i.id, i]));
      setData((prev) => ({
        ...prev,
        items: prev.items.map((i) => updatedMap.get(i.id) ?? i),
        stocktakes: [record, ...prev.stocktakes].slice(0, 50),
        logs: [log, ...prev.logs].slice(0, 300),
      }));

      enqueueMutations([
        ...updatedItems.map((i) => ({
          table: 'homestay_items' as const,
          op: 'upsert' as const,
          payload: i as unknown as Record<string, unknown>,
        })),
        { table: 'homestay_stocktakes', op: 'upsert', payload: record as unknown as Record<string, unknown> },
        { table: 'homestay_logs', op: 'upsert', payload: log as unknown as Record<string, unknown> },
      ]);

      return record;
    },
    [createLog, enqueueMutations, itemStatsMap]
  );

  const importSnapshot = useCallback(
    (snapshot: AppDataSnapshot) => {
      const ws = settingsRef.current.workspaceId;
      const normalized: AppDataSnapshot = {
        items: snapshot.items.map((i) => ({ ...i, workspace_id: ws })),
        rooms: snapshot.rooms.map((r) => ({ ...r, workspace_id: ws })),
        roomStocks: snapshot.roomStocks.map((s) => ({ ...s, workspace_id: ws })),
        logs: snapshot.logs.map((l) => ({ ...l, workspace_id: ws })),
        stocktakes: snapshot.stocktakes.map((st) => ({ ...st, workspace_id: ws })),
      };
      setData(normalized);
      if (isCloudConfigured(settingsRef.current)) {
        void pushFullWorkspaceSnapshot(
          settingsRef.current.supabaseUrl,
          settingsRef.current.supabaseAnonKey,
          normalized,
          ws
        );
      }
    },
    []
  );

  const resetToDemoData = useCallback(() => {
    const demo = createDefaultData(settingsRef.current.workspaceId);
    setData(demo);
  }, []);

  return {
    settings,
    updateSettings,
    data,
    syncStatus,
    syncError,
    lastSyncedAt,
    pendingCount: pendingQueue.length,
    syncFromCloud,
    pushLocalToCloud,
    getItemStats,
    addItem,
    updateItem,
    deleteItem,
    transferItemStatus,
    addRoom,
    updateRoom,
    deleteRoom,
    adjustRoomStock,
    checkoutRoomDirty,
    refillRoomToStandard,
    commitStocktake,
    importSnapshot,
    resetToDemoData,
  };
}
