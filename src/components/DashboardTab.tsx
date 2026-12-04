import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  ClipboardCheck,
  Clock,
  Droplets,
  Package,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
import {
  ACTION_LABELS,
  ROOM_STATUS_LABELS,
  type ComputedItemStats,
  type InventoryItem,
  type InventoryLog,
  type Room,
} from '../types';

interface DashboardTabProps {
  items: InventoryItem[];
  rooms: Room[];
  logs: InventoryLog[];
  getItemStats: (itemId: string) => ComputedItemStats;
  onNavigate: (tab: 'inventory' | 'rooms' | 'stocktake' | 'settings') => void;
  onQuickRestock: (itemId: string, qty: number) => void;
  onOpenRoom: (roomId: string) => void;
}

export function DashboardTab({
  items,
  rooms,
  logs,
  getItemStats,
  onNavigate,
  onQuickRestock,
  onOpenRoom,
}: DashboardTabProps) {
  const summary = items.reduce(
    (acc, item) => {
      const s = getItemStats(item.id);
      acc.totalUsable += s.usableTotal;
      acc.clean += item.clean_qty;
      acc.inRoom += s.inRoomQty;
      acc.dirty += item.dirty_qty;
      acc.washing += item.washing_qty;
      acc.damaged += item.damaged_qty;
      return acc;
    },
    { totalUsable: 0, clean: 0, inRoom: 0, dirty: 0, washing: 0, damaged: 0 }
  );

  const lowStockItems = items.filter((i) => getItemStats(i.id).isLowStock);
  const dirtyRooms = rooms.filter((r) => r.status === 'vacant_dirty');
  const recentLogs = logs.slice(0, 6);

  return (
    <div className="space-y-4 pb-6">
      {/* Top KPI Grid */}
      <div className="rounded-2xl bg-gradient-to-br from-teal-700 to-teal-900 p-4 text-white shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-teal-100">在册物资总数（含客房在用）</p>
            <p className="mt-0.5 text-3xl font-bold tracking-tight">{summary.totalUsable}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stocktake')}
            className="flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs active:bg-white/25"
          >
            <ClipboardCheck className="h-4 w-4" />
            开始盘点
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[11px] text-teal-100">干净库存</p>
            <p className="mt-0.5 text-lg font-bold">{summary.clean}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[11px] text-teal-100">客房在用</p>
            <p className="mt-0.5 text-lg font-bold">{summary.inRoom}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[11px] text-teal-100">待洗</p>
            <p className="mt-0.5 text-lg font-bold text-amber-200">{summary.dirty}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-2">
            <p className="text-[11px] text-teal-100">送洗中</p>
            <p className="mt-0.5 text-lg font-bold text-sky-200">{summary.washing}</p>
          </div>
        </div>
      </div>

      {/* Quick Entry Buttons */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-3 text-slate-700 shadow-xs active:bg-slate-50"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Package className="h-5 w-5" />
          </div>
          <span className="text-xs font-semibold">物资与送洗</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('rooms')}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-3 text-slate-700 shadow-xs active:bg-slate-50"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <BedDouble className="h-5 w-5" />
          </div>
          <span className="text-xs font-semibold">查房与补货</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('stocktake')}
          className="flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-3 text-slate-700 shadow-xs active:bg-slate-50"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Sparkles className="h-5 w-5" />
          </div>
          <span className="text-xs font-semibold">快速盘点</span>
        </button>
      </div>

      {/* Low Stock Alerts */}
      {lowStockItems.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-rose-800">
              <AlertTriangle className="h-4 w-4" />
              <h2 className="text-sm font-bold">低库存预警 ({lowStockItems.length})</h2>
            </div>
            <span className="text-[11px] text-rose-600">干净库存低于安全线</span>
          </div>
          <div className="space-y-2">
            {lowStockItems.map((item) => {
              const stats = getItemStats(item.id);
              const suggestQty = Math.max(10, stats.shortage + 5);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5 shadow-2xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      干净仅剩 <span className="font-bold text-rose-600">{item.clean_qty}</span> {item.unit}（预警线{' '}
                      {item.min_stock} · 送洗中 {item.washing_qty}）
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickRestock(item.id, suggestQty)}
                    className="flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white active:bg-rose-700"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />+{suggestQty}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Dirty Rooms / Laundry Reminder */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-slate-800">
            <BedDouble className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-bold">客房状态概况 ({rooms.length} 间)</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="flex items-center gap-0.5 text-xs font-medium text-teal-700"
          >
            全部房间 <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center text-xs">
          {(['occupied', 'vacant_clean', 'vacant_dirty', 'maintenance'] as const).map((status) => {
            const count = rooms.filter((r) => r.status === status).length;
            const styles = {
              occupied: 'bg-blue-50 text-blue-700',
              vacant_clean: 'bg-emerald-50 text-emerald-700',
              vacant_dirty: 'bg-amber-50 text-amber-700',
              maintenance: 'bg-slate-100 text-slate-600',
            }[status];
            return (
              <div key={status} className={`rounded-xl py-2 ${styles}`}>
                <p className="text-[11px]">{ROOM_STATUS_LABELS[status]}</p>
                <p className="mt-0.5 text-base font-bold">{count}</p>
              </div>
            );
          })}
        </div>

        {dirtyRooms.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-2.5">
            <span className="self-center text-xs text-amber-700 font-medium">待打扫房间：</span>
            {dirtyRooms.map((room) => (
              <button
                key={room.id}
                type="button"
                onClick={() => onOpenRoom(room.id)}
                className="rounded-lg bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 active:bg-amber-200"
              >
                {room.room_number}房
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Laundry Summary Banner */}
      {(summary.dirty > 0 || summary.washing > 0) && (
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="flex w-full items-center justify-between rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-left active:bg-indigo-100/70"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-indigo-950">布草洗涤进度</p>
              <p className="text-xs text-indigo-700">
                待洗 {summary.dirty} 件 · 送洗未归 {summary.washing} 件 · 累计报损 {summary.damaged} 件
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-indigo-500" />
        </button>
      )}

      {/* Recent Logs */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
        <div className="mb-2.5 flex items-center gap-1.5 text-slate-800">
          <Clock className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-bold">最近变动记录</h2>
        </div>
        {recentLogs.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">暂无操作流水</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentLogs.map((log) => (
              <div key={log.id} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {ACTION_LABELS[log.action] ?? log.action}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-800">{log.item_name}</span>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {new Date(log.created_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{log.delta_summary}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  操作人：{log.operator}
                  {log.note ? ` · ${log.note}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
