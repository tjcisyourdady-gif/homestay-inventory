import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  CheckCircle2,
  Droplets,
  Plus,
  Settings2,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { ActionResult } from '../store/useInventoryStore';
import {
  CATEGORY_LABELS,
  ROOM_STATUS_LABELS,
  type InventoryItem,
  type Room,
  type RoomStatus,
  type RoomStock,
  type RoomStockCondition,
} from '../types';

interface RoomsTabProps {
  rooms: Room[];
  items: InventoryItem[];
  roomStocks: RoomStock[];
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string | null) => void;
  onAddRoom: (input: {
    room_number: string;
    floor: string;
    room_type: string;
    status: RoomStatus;
    notes: string;
    initialStandards?: Record<string, number>;
  }) => void;
  onUpdateRoom: (roomId: string, patch: Partial<Omit<Room, 'id' | 'workspace_id'>>) => void;
  onDeleteRoom: (roomId: string) => void;
  onAdjustRoomStock: (
    roomId: string,
    itemId: string,
    patch: { current_qty?: number; standard_qty?: number; condition?: RoomStockCondition },
    syncMode?: 'none' | 'from_clean' | 'to_dirty' | 'to_damaged',
    note?: string
  ) => ActionResult;
  onCheckoutDirty: (roomId: string) => number;
  onRefillStandard: (roomId: string) => { filledCount: number; shortages: string[] };
  onToast: (msg: string) => void;
}

const STATUS_STYLE: Record<RoomStatus, string> = {
  occupied: 'bg-blue-100 text-blue-800 border-blue-200',
  vacant_clean: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  vacant_dirty: 'bg-amber-100 text-amber-900 border-amber-200',
  maintenance: 'bg-slate-200 text-slate-700 border-slate-300',
};

export function RoomsTab({
  rooms,
  items,
  roomStocks,
  selectedRoomId,
  onSelectRoom,
  onAddRoom,
  onUpdateRoom,
  onDeleteRoom,
  onAdjustRoomStock,
  onCheckoutDirty,
  onRefillStandard,
  onToast,
}: RoomsTabProps) {
  const [floorFilter, setFloorFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RoomStatus>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);

  const [newRoom, setNewRoom] = useState({
    room_number: '',
    floor: '1楼',
    room_type: '大床房',
    status: 'vacant_clean' as RoomStatus,
    notes: '',
    preset: 'king' as 'king' | 'twin' | 'empty',
  });

  const floors = useMemo(() => {
    const set = new Set(rooms.map((r) => r.floor || '默认'));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
  }, [rooms]);

  const itemMap = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;

  const handleCreateRoom = () => {
    if (!newRoom.room_number.trim()) return;
    const initialStandards: Record<string, number> = {};
    if (newRoom.preset !== 'empty') {
      const mult = newRoom.preset === 'twin' ? 2 : 1;
      for (const item of items) {
        if (!item.track_in_rooms) continue;
        if (item.name.includes('浴巾') || item.name.includes('面巾') || item.name.includes('牙具') || item.name.includes('拖鞋') || item.name.includes('矿泉水')) {
          initialStandards[item.id] = 2 * mult;
        } else if (item.name.includes('四件套')) {
          initialStandards[item.id] = mult;
        } else if (item.name.includes('地巾') || item.name.includes('吹风机')) {
          initialStandards[item.id] = 1;
        }
      }
    }

    onAddRoom({
      room_number: newRoom.room_number,
      floor: newRoom.floor,
      room_type: newRoom.room_type,
      status: newRoom.status,
      notes: newRoom.notes,
      initialStandards,
    });
    setShowCreateModal(false);
    setNewRoom({
      room_number: '',
      floor: '1楼',
      room_type: '大床房',
      status: 'vacant_clean',
      notes: '',
      preset: 'king',
    });
    onToast('已添加新房间');
  };

  // ---------------- Room Detail View ----------------
  if (selectedRoom) {
    const stocks = roomStocks.filter((s) => s.room_id === selectedRoom.id);
    const stockByItem = new Map(stocks.map((s) => [s.item_id, s]));
    const activeStocks = stocks.filter((s) => s.standard_qty > 0 || s.current_qty > 0);
    const totalShortage = activeStocks.reduce((sum, s) => sum + Math.max(0, s.standard_qty - s.current_qty), 0);

    return (
      <div className="space-y-3 pb-6">
        {/* Room Detail Header */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onSelectRoom(null)}
              className="flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 active:bg-slate-200"
            >
              <ArrowLeft className="h-4 w-4" />
              返回房间列表
            </button>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowConfigModal(true)}
                className="flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 active:bg-slate-50"
              >
                <Settings2 className="h-3.5 w-3.5" />
                配置标配
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`确定删除 ${selectedRoom.room_number} 房？`)) {
                    onDeleteRoom(selectedRoom.id);
                    onSelectRoom(null);
                    onToast('已删除房间');
                  }
                }}
                className="rounded-xl border border-rose-200 p-1.5 text-rose-600 active:bg-rose-50"
                title="删除房间"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-end justify-between">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900">{selectedRoom.room_number} 房</h2>
              <p className="text-xs text-slate-500">
                {selectedRoom.floor} · {selectedRoom.room_type}
                {selectedRoom.notes ? ` · ${selectedRoom.notes}` : ''}
              </p>
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[selectedRoom.status]}`}>
              {ROOM_STATUS_LABELS[selectedRoom.status]}
            </span>
          </div>

          {/* Room Status Switcher */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {(['occupied', 'vacant_clean', 'vacant_dirty', 'maintenance'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onUpdateRoom(selectedRoom.id, { status: st })}
                className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                  selectedRoom.status === st
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-600 active:bg-slate-200'
                }`}
              >
                {ROOM_STATUS_LABELS[st]}
              </button>
            ))}
          </div>

          {/* One-Tap Housekeeping Workflows */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onCheckoutDirty(selectedRoom.id);
                onToast(`${selectedRoom.room_number}房已退房收脏，布草已转入待洗`);
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-white shadow-2xs active:bg-amber-600"
            >
              <Droplets className="h-4 w-4" />
              一键退房收脏
            </button>
            <button
              type="button"
              onClick={() => {
                const res = onRefillStandard(selectedRoom.id);
                if (res.shortages.length > 0) {
                  onToast(`部分物资仓库库存不足：${res.shortages.join('、')}`);
                } else {
                  onToast(`${selectedRoom.room_number}房已按标配补齐，已扣减仓库库存`);
                }
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-2xs active:bg-emerald-700"
            >
              <Sparkles className="h-4 w-4" />
              按标配补齐{totalShortage > 0 ? ` (缺${totalShortage})` : ''}
            </button>
          </div>
        </div>

        {/* Room Items List */}
        <div className="space-y-2.5">
          {activeStocks.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-400">
              该房间尚未配置标配物资，请点击右上角「配置标配」
            </div>
          ) : (
            activeStocks.map((stock) => {
              const item = itemMap.get(stock.item_id);
              if (!item) return null;
              const isShort = stock.current_qty < stock.standard_qty;

              return (
                <div
                  key={stock.id}
                  className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                    stock.condition !== 'good'
                      ? 'border-rose-300'
                      : isShort
                        ? 'border-amber-300'
                        : 'border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        标配 {stock.standard_qty} {item.unit} · 仓库干净余量 {item.clean_qty} {item.unit}
                      </p>
                    </div>

                    {/* Big Touch Stepper */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onAdjustRoomStock(
                            selectedRoom.id,
                            item.id,
                            { current_qty: Math.max(0, stock.current_qty - 1) },
                            item.category === 'linen' ? 'to_dirty' : 'none',
                            '房内减少'
                          )
                        }
                        className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-lg font-bold text-slate-700 active:bg-slate-200"
                      >
                        -
                      </button>
                      <div className="w-11 text-center">
                        <span className={`text-lg font-extrabold ${isShort ? 'text-amber-600' : 'text-teal-800'}`}>
                          {stock.current_qty}
                        </span>
                        <span className="text-xs text-slate-400">/{stock.standard_qty}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const res = onAdjustRoomStock(
                            selectedRoom.id,
                            item.id,
                            { current_qty: stock.current_qty + 1 },
                            'from_clean',
                            '房内补充'
                          );
                          if (!res.ok) onToast(res.message);
                        }}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-lg font-bold text-white active:bg-teal-800"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Quick Condition & Damage Actions */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div className="flex gap-1.5">
                      {(
                        [
                          ['good', '正常'],
                          ['needs_replace', '需更换'],
                          ['missing', '缺失'],
                        ] as const
                      ).map(([cond, label]) => (
                        <button
                          key={cond}
                          type="button"
                          onClick={() => onAdjustRoomStock(selectedRoom.id, item.id, { condition: cond }, 'none')}
                          className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${
                            stock.condition === cond
                              ? cond === 'good'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {stock.current_qty > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onAdjustRoomStock(
                            selectedRoom.id,
                            item.id,
                            { current_qty: stock.current_qty - 1 },
                            'to_damaged',
                            `${selectedRoom.room_number}房现场报损`
                          );
                          onToast(`已将 ${selectedRoom.room_number}房 1${item.unit}${item.name} 记为报损`);
                        }}
                        className="flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 active:bg-rose-100"
                      >
                        <TriangleAlert className="h-3 w-3" />
                        报损 -1
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Configure Room Standard Modal */}
        {showConfigModal && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-3 backdrop-blur-xs sm:items-center">
            <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">{selectedRoom.room_number}房 · 配置标配物资</h3>
                <button type="button" onClick={() => setShowConfigModal(false)} className="p-1 text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">设置该房间每种物资的标准配备数量（设为 0 表示此房间不配该项）</p>

              <div className="mt-3 divide-y divide-slate-100">
                {items.map((item) => {
                  const s = stockByItem.get(item.id);
                  const std = s?.standard_qty ?? 0;
                  return (
                    <div key={item.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{item.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {CATEGORY_LABELS[item.category]} · 当前房内 {s?.current_qty ?? 0} {item.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onAdjustRoomStock(selectedRoom.id, item.id, { standard_qty: Math.max(0, std - 1) }, 'none')
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 font-bold"
                        >
                          -
                        </button>
                        <span className="w-7 text-center text-sm font-bold">{std}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onAdjustRoomStock(selectedRoom.id, item.id, { standard_qty: std + 1 }, 'none')
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 font-bold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="mt-4 w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white"
              >
                完成配置
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- Room List View ----------------
  const filteredRooms = rooms.filter((r) => {
    if (floorFilter !== 'all' && r.floor !== floorFilter) return false;
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-3 pb-6">
      <div className="flex items-center justify-between gap-2">
        <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setFloorFilter('all')}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
              floorFilter === 'all' ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            全部楼层
          </button>
          {floors.map((fl) => (
            <button
              key={fl}
              type="button"
              onClick={() => setFloorFilter(fl)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
                floorFilter === fl ? 'bg-teal-700 text-white' : 'border border-slate-200 bg-white text-slate-600'
              }`}
            >
              {fl}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="flex shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white active:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          加房间
        </button>
      </div>

      {/* Status Filter */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {(['all', 'occupied', 'vacant_clean', 'vacant_dirty', 'maintenance'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
              statusFilter === st ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 border border-slate-200'
            }`}
          >
            {st === 'all' ? '全部状态' : ROOM_STATUS_LABELS[st]}
          </button>
        ))}
      </div>

      {/* Room Cards Grid */}
      {filteredRooms.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-400">
          暂无符合条件的房间
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filteredRooms.map((room) => {
            const rStocks = roomStocks.filter((s) => s.room_id === room.id && s.standard_qty > 0);
            const totalInRoom = rStocks.reduce((sum, s) => sum + s.current_qty, 0);
            const shortItems = rStocks.filter((s) => s.current_qty < s.standard_qty).length;
            const issueItems = rStocks.filter((s) => s.condition !== 'good').length;

            // Show towel preview for quick glance
            const towelPreview = rStocks
              .filter((s) => {
                const it = itemMap.get(s.item_id);
                return it?.category === 'linen';
              })
              .slice(0, 2);

            return (
              <button
                key={room.id}
                type="button"
                onClick={() => onSelectRoom(room.id)}
                className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-xs active:scale-[0.99] active:bg-slate-50 transition"
              >
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <BedDouble className="h-4 w-4 text-teal-700" />
                      <span className="text-lg font-extrabold text-slate-900">{room.room_number}</span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {room.floor} · {room.room_type}
                    </p>
                  </div>
                  <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[room.status]}`}>
                    {ROOM_STATUS_LABELS[room.status]}
                  </span>
                </div>

                <div className="mt-3 space-y-1">
                  {towelPreview.map((s) => {
                    const it = itemMap.get(s.item_id);
                    if (!it) return null;
                    return (
                      <div key={s.id} className="flex items-center justify-between text-xs">
                        <span className="truncate text-slate-600">{it.name}</span>
                        <span
                          className={`font-semibold ${
                            s.current_qty < s.standard_qty ? 'text-amber-600' : 'text-slate-800'
                          }`}
                        >
                          {s.current_qty}/{s.standard_qty}
                          {it.unit}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                  <span className="text-slate-500">房内共 {totalInRoom} 件</span>
                  {shortItems > 0 || issueItems > 0 ? (
                    <span className="flex items-center gap-0.5 font-semibold text-amber-600">
                      <AlertCircle className="h-3 w-3" />
                      {shortItems > 0 ? `缺${shortItems}项` : `异常${issueItems}`}
                    </span>
                  ) : (
                    <span className="flex items-center gap-0.5 font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3 w-3" />
                      达标
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Add Room Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-3 backdrop-blur-xs sm:items-center">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">新增民宿客房</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-slate-600">房间号</label>
                  <input
                    type="text"
                    value={newRoom.room_number}
                    onChange={(e) => setNewRoom({ ...newRoom, room_number: e.target.value })}
                    placeholder="如：301、听风阁"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">楼层/区域</label>
                  <input
                    type="text"
                    value={newRoom.floor}
                    onChange={(e) => setNewRoom({ ...newRoom, floor: e.target.value })}
                    placeholder="如：3楼、独栋"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">房型</label>
                <input
                  type="text"
                  value={newRoom.room_type}
                  onChange={(e) => setNewRoom({ ...newRoom, room_type: e.target.value })}
                  placeholder="大床房 / 双床房 / 亲子套房"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">初始化标配模板</label>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  {(
                    [
                      ['king', '大床房标配'],
                      ['twin', '双床房标配'],
                      ['empty', '空白自定'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setNewRoom({ ...newRoom, preset: key })}
                      className={`rounded-xl border py-2 text-xs font-semibold ${
                        newRoom.preset === key
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">备注（可选）</label>
                <input
                  type="text"
                  value={newRoom.notes}
                  onChange={(e) => setNewRoom({ ...newRoom, notes: e.target.value })}
                  placeholder="如：带露台、加床"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleCreateRoom}
                className="flex-1 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white active:bg-teal-800"
              >
                创建房间
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
