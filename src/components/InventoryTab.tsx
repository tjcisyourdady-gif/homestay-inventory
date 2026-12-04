import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  Edit3,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { ActionResult, TransferAction } from '../store/useInventoryStore';
import {
  CATEGORY_LABELS,
  type ComputedItemStats,
  type InventoryItem,
  type ItemCategory,
  type Room,
  type RoomStock,
} from '../types';

interface InventoryTabProps {
  items: InventoryItem[];
  rooms: Room[];
  roomStocks: RoomStock[];
  getItemStats: (itemId: string) => ComputedItemStats;
  onAddItem: (input: {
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
  }) => void;
  onUpdateItem: (itemId: string, patch: Partial<Omit<InventoryItem, 'id' | 'workspace_id'>>, note?: string) => void;
  onDeleteItem: (itemId: string) => void;
  onTransfer: (itemId: string, action: TransferAction, qty: number, note?: string) => ActionResult;
  onOpenRoom: (roomId: string) => void;
  onToast: (msg: string) => void;
}

const TRANSFER_META: Record<TransferAction, { title: string; desc: string; color: string }> = {
  restock: { title: '采购/补充入库', desc: '增加仓库可用库存（在册总数同步增加）', color: 'bg-emerald-600' },
  send_wash_from_dirty: { title: '送洗登记', desc: '从「待洗」转入「送洗中」，在册总数保持不变', color: 'bg-indigo-600' },
  send_wash_from_clean: { title: '送洗登记', desc: '从「干净」转入「送洗中」（如重洗/新布草下水）', color: 'bg-indigo-600' },
  return_wash: { title: '洗净入库', desc: '洗涤厂送回，从「送洗中」转回「干净可用」', color: 'bg-teal-700' },
  mark_dirty: { title: '登记脏布草', desc: '从「干净」转入「待洗」', color: 'bg-amber-600' },
  damage_from_clean: { title: '报损登记', desc: '扣减可用库存并计入报损累计', color: 'bg-rose-600' },
  damage_from_dirty: { title: '报损登记', desc: '从「待洗」扣减并计入报损累计', color: 'bg-rose-600' },
  damage_from_washing: { title: '报损登记', desc: '洗涤损耗/洗坏，从「送洗中」转入报损累计', color: 'bg-rose-600' },
};

function getTransferMaxQty(item: InventoryItem, action: TransferAction): number | null {
  switch (action) {
    case 'restock':
      return null; // 采购入库无上限
    case 'send_wash_from_dirty':
    case 'damage_from_dirty':
      return item.dirty_qty;
    case 'send_wash_from_clean':
    case 'damage_from_clean':
    case 'mark_dirty':
      return item.clean_qty;
    case 'return_wash':
    case 'damage_from_washing':
      return item.washing_qty;
  }
}

export function InventoryTab({
  items,
  rooms,
  roomStocks,
  getItemStats,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onTransfer,
  onOpenRoom,
  onToast,
}: InventoryTabProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ItemCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [transferModal, setTransferModal] = useState<{ item: InventoryItem; action: TransferAction } | null>(null);
  const [transferQty, setTransferQty] = useState('1');
  const [transferNote, setTransferNote] = useState('');

  const [editorModal, setEditorModal] = useState<{ mode: 'create' | 'edit'; item?: InventoryItem } | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'linen' as ItemCategory,
    unit: '条',
    clean_qty: '10',
    dirty_qty: '0',
    washing_qty: '0',
    damaged_qty: '0',
    min_stock: '5',
    track_in_rooms: true,
    notes: '',
  });

  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const filtered = items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (search.trim() && !item.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const openCreateModal = () => {
    setForm({
      name: '',
      category: 'linen',
      unit: '条',
      clean_qty: '10',
      dirty_qty: '0',
      washing_qty: '0',
      damaged_qty: '0',
      min_stock: '5',
      track_in_rooms: true,
      notes: '',
    });
    setEditorModal({ mode: 'create' });
  };

  const openEditModal = (item: InventoryItem) => {
    setForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      clean_qty: String(item.clean_qty),
      dirty_qty: String(item.category === 'linen' ? item.dirty_qty : 0),
      washing_qty: String(item.category === 'linen' ? item.washing_qty : 0),
      damaged_qty: String(item.damaged_qty),
      min_stock: String(item.min_stock),
      track_in_rooms: item.track_in_rooms,
      notes: item.notes,
    });
    setEditorModal({ mode: 'edit', item });
  };

  const handleSaveForm = () => {
    if (!form.name.trim()) return;
    const isLinen = form.category === 'linen';
    const payload = {
      name: form.name.trim(),
      category: form.category,
      unit: form.unit.trim() || '件',
      clean_qty: Math.max(0, parseInt(form.clean_qty, 10) || 0),
      dirty_qty: isLinen ? Math.max(0, parseInt(form.dirty_qty, 10) || 0) : 0,
      washing_qty: isLinen ? Math.max(0, parseInt(form.washing_qty, 10) || 0) : 0,
      damaged_qty: Math.max(0, parseInt(form.damaged_qty, 10) || 0),
      min_stock: Math.max(0, parseInt(form.min_stock, 10) || 0),
      track_in_rooms: form.track_in_rooms,
      notes: form.notes.trim(),
    };

    if (editorModal?.mode === 'edit' && editorModal.item) {
      onUpdateItem(editorModal.item.id, payload, '手动编辑台账');
    } else {
      onAddItem(payload);
    }
    setEditorModal(null);
  };

  const selectTransferAction = (item: InventoryItem, action: TransferAction) => {
    const maxQty = getTransferMaxQty(item, action);
    let defaultQty = 1;
    if (action === 'restock') {
      defaultQty = 10;
    } else if (action === 'send_wash_from_dirty' || action === 'return_wash') {
      defaultQty = maxQty && maxQty > 0 ? maxQty : 0;
    } else if (maxQty !== null) {
      defaultQty = maxQty > 0 ? 1 : 0;
    }
    setTransferQty(String(defaultQty));
    setTransferModal({ item, action });
  };

  const openTransfer = (item: InventoryItem, kind: 'restock' | 'send_wash' | 'return_wash' | 'damage') => {
    setTransferNote('');
    if (kind === 'restock') {
      selectTransferAction(item, 'restock');
      return;
    }
    if (kind === 'send_wash') {
      const action: TransferAction = item.dirty_qty > 0 ? 'send_wash_from_dirty' : 'send_wash_from_clean';
      selectTransferAction(item, action);
      return;
    }
    if (kind === 'return_wash') {
      if (item.washing_qty <= 0) {
        onToast(`「${item.name}」当前没有送洗中的数量，无需洗回`);
        return;
      }
      selectTransferAction(item, 'return_wash');
      return;
    }
    // damage
    if (item.category === 'linen') {
      const action: TransferAction =
        item.dirty_qty > 0 ? 'damage_from_dirty' : item.clean_qty > 0 ? 'damage_from_clean' : 'damage_from_washing';
      selectTransferAction(item, action);
    } else {
      selectTransferAction(item, 'damage_from_clean');
    }
  };

  const modalMaxQty = transferModal ? getTransferMaxQty(transferModal.item, transferModal.action) : null;
  const parsedQty = parseInt(transferQty, 10) || 0;
  const isOverLimit = modalMaxQty !== null && parsedQty > modalMaxQty;
  const isSourceEmpty = modalMaxQty !== null && modalMaxQty <= 0;
  const canSubmitTransfer = parsedQty > 0 && !isOverLimit && !isSourceEmpty;

  const handleConfirmTransfer = () => {
    if (!transferModal || !canSubmitTransfer) return;
    const res = onTransfer(transferModal.item.id, transferModal.action, parsedQty, transferNote.trim());
    onToast(res.message);
    if (res.ok) {
      setTransferModal(null);
    }
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Search + Add */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索毛巾、四件套、拖鞋..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm outline-none focus:border-teal-600"
          />
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="flex shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-3.5 py-2.5 text-sm font-semibold text-white active:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          新增
        </button>
      </div>

      {/* Category Filter */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
        {(['all', 'linen', 'consumable', 'equipment'] as const).map((cat) => {
          const active = category === cat;
          const label = cat === 'all' ? `全部 (${items.length})` : CATEGORY_LABELS[cat];
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-teal-700 text-white shadow-2xs'
                  : 'border border-slate-200 bg-white text-slate-600 active:bg-slate-50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* Item List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-400">
          没有匹配的物资，点击右上角「新增」添加
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const stats = getItemStats(item.id);
            const isLinen = item.category === 'linen';
            const isExpanded = expandedId === item.id;
            const itemRoomStocks = roomStocks
              .filter((s) => s.item_id === item.id && (s.current_qty > 0 || s.standard_qty > 0))
              .sort((a, b) => {
                const ra = roomMap.get(a.room_id)?.room_number ?? '';
                const rb = roomMap.get(b.room_id)?.room_number ?? '';
                return ra.localeCompare(rb, 'zh-CN', { numeric: true });
              });

            return (
              <div
                key={item.id}
                className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                  stats.isLowStock ? 'border-rose-300' : 'border-slate-200/80'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-base font-bold text-slate-900">{item.name}</h3>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                      {stats.isLowStock && (
                        <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                          低库存
                        </span>
                      )}
                    </div>
                    {item.notes && <p className="mt-0.5 truncate text-xs text-slate-400">{item.notes}</p>}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-slate-400">在册总数</p>
                    <p className="text-xl font-extrabold text-teal-800 leading-tight">
                      {stats.usableTotal}
                      <span className="ml-0.5 text-xs font-normal text-slate-500">{item.unit}</span>
                    </p>
                  </div>
                </div>

                {/* Status Pills: Linen has 5 states; Consumables/Equipment only show 3 states */}
                {isLinen ? (
                  <div className="mt-3 grid grid-cols-5 gap-1.5 text-center">
                    <div className="rounded-xl bg-emerald-50 py-1.5">
                      <p className="text-[10px] text-emerald-700">干净</p>
                      <p className="text-sm font-bold text-emerald-900">{item.clean_qty}</p>
                    </div>
                    <div className="rounded-xl bg-blue-50 py-1.5">
                      <p className="text-[10px] text-blue-700">客房在用</p>
                      <p className="text-sm font-bold text-blue-900">{stats.inRoomQty}</p>
                    </div>
                    <div className="rounded-xl bg-amber-50 py-1.5">
                      <p className="text-[10px] text-amber-700">待洗</p>
                      <p className="text-sm font-bold text-amber-900">{item.dirty_qty}</p>
                    </div>
                    <div className="rounded-xl bg-indigo-50 py-1.5">
                      <p className="text-[10px] text-indigo-700">送洗中</p>
                      <p className="text-sm font-bold text-indigo-900">{item.washing_qty}</p>
                    </div>
                    <div className="rounded-xl bg-rose-50 py-1.5">
                      <p className="text-[10px] text-rose-700">报损</p>
                      <p className="text-sm font-bold text-rose-900">{item.damaged_qty}</p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-emerald-50 py-1.5">
                      <p className="text-[10px] text-emerald-700">仓库可用</p>
                      <p className="text-sm font-bold text-emerald-900">{item.clean_qty}</p>
                    </div>
                    <div className="rounded-xl bg-blue-50 py-1.5">
                      <p className="text-[10px] text-blue-700">客房在用</p>
                      <p className="text-sm font-bold text-blue-900">{stats.inRoomQty}</p>
                    </div>
                    <div className="rounded-xl bg-rose-50 py-1.5">
                      <p className="text-[10px] text-rose-700">
                        {item.category === 'equipment' ? '损坏报废' : '损耗报废'}
                      </p>
                      <p className="text-sm font-bold text-rose-900">{item.damaged_qty}</p>
                    </div>
                  </div>
                )}

                {/* Quick Status Actions */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openTransfer(item, 'restock')}
                    className="flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 active:bg-emerald-100"
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    入库
                  </button>
                  {isLinen && (
                    <>
                      <button
                        type="button"
                        onClick={() => openTransfer(item, 'send_wash')}
                        disabled={item.dirty_qty === 0 && item.clean_qty === 0}
                        className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 active:bg-indigo-100 disabled:opacity-40"
                      >
                        <Droplets className="h-3.5 w-3.5" />
                        送洗
                      </button>
                      <button
                        type="button"
                        onClick={() => openTransfer(item, 'return_wash')}
                        disabled={item.washing_qty === 0}
                        className="flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 active:bg-teal-100 disabled:opacity-40"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        洗回
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openTransfer(item, 'damage')}
                    disabled={item.clean_qty === 0 && (!isLinen || (item.dirty_qty === 0 && item.washing_qty === 0))}
                    className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 active:bg-rose-100 disabled:opacity-40"
                  >
                    <TriangleAlert className="h-3.5 w-3.5" />
                    报损
                  </button>

                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="rounded-lg p-1.5 text-slate-500 active:bg-slate-100"
                      title="编辑物资"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="flex items-center gap-0.5 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 active:bg-slate-200"
                    >
                      房间分布 ({stats.roomCount})
                      {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Expanded Per-Room Breakdown */}
                {isExpanded && (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                      <span>各房间当前分布（点击房间号跳转管理）</span>
                      <span>预警线：{item.min_stock} {item.unit}</span>
                    </div>
                    {itemRoomStocks.length === 0 ? (
                      <p className="py-2 text-center text-xs text-slate-400">暂未分配到具体房间</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {itemRoomStocks.map((rs) => {
                          const room = roomMap.get(rs.room_id);
                          const isShort = rs.current_qty < rs.standard_qty;
                          return (
                            <button
                              key={rs.id}
                              type="button"
                              onClick={() => onOpenRoom(rs.room_id)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                isShort
                                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                                  : 'border-slate-200 bg-white text-slate-700'
                              }`}
                            >
                              {room?.room_number ?? rs.room_id}房：{rs.current_qty}/{rs.standard_qty}
                              {item.unit}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Quick Transfer Modal */}
      {transferModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-3 backdrop-blur-xs sm:items-center">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {transferModal.item.name} · {TRANSFER_META[transferModal.action].title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{TRANSFER_META[transferModal.action].desc}</p>
              </div>
              <button type="button" onClick={() => setTransferModal(null)} className="p-1 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Source Selector for Send Wash (Dirty or Clean) */}
            {(transferModal.action === 'send_wash_from_dirty' ||
              transferModal.action === 'send_wash_from_clean') && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => selectTransferAction(transferModal.item, 'send_wash_from_dirty')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'send_wash_from_dirty'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  从待洗送洗 ({transferModal.item.dirty_qty})
                </button>
                <button
                  type="button"
                  onClick={() => selectTransferAction(transferModal.item, 'send_wash_from_clean')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'send_wash_from_clean'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  从干净送洗 ({transferModal.item.clean_qty})
                </button>
              </div>
            )}

            {/* Source Selector for Damage (Linen has 3 sources; non-linen only has clean) */}
            {transferModal.action.startsWith('damage_') && transferModal.item.category === 'linen' && (
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => selectTransferAction(transferModal.item, 'damage_from_dirty')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'damage_from_dirty'
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  待洗 ({transferModal.item.dirty_qty})
                </button>
                <button
                  type="button"
                  onClick={() => selectTransferAction(transferModal.item, 'damage_from_clean')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'damage_from_clean'
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  干净 ({transferModal.item.clean_qty})
                </button>
                <button
                  type="button"
                  onClick={() => selectTransferAction(transferModal.item, 'damage_from_washing')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'damage_from_washing'
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  送洗中 ({transferModal.item.washing_qty})
                </button>
              </div>
            )}

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600">
                  数量（{transferModal.item.unit}）
                  {modalMaxQty !== null && (
                    <span className="ml-1.5 font-normal text-slate-400">
                      上限 {modalMaxQty} {transferModal.item.unit}
                    </span>
                  )}
                </label>
                {modalMaxQty !== null && modalMaxQty > 0 && (
                  <button
                    type="button"
                    onClick={() => setTransferQty(String(modalMaxQty))}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-teal-700 active:bg-slate-200"
                  >
                    全部 ({modalMaxQty})
                  </button>
                )}
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={parsedQty <= 1 || isSourceEmpty}
                  onClick={() => setTransferQty(String(Math.max(1, parsedQty - 1)))}
                  className="flex h-11 w-12 items-center justify-center rounded-xl border border-slate-200 text-lg font-bold active:bg-slate-100 disabled:opacity-40"
                >
                  -
                </button>
                <input
                  type="number"
                  min={isSourceEmpty ? 0 : 1}
                  max={modalMaxQty ?? undefined}
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className={`h-11 flex-1 rounded-xl border text-center text-lg font-bold outline-none ${
                    isOverLimit || isSourceEmpty
                      ? 'border-rose-400 bg-rose-50 text-rose-700'
                      : 'border-slate-200 focus:border-teal-600'
                  }`}
                />
                <button
                  type="button"
                  disabled={isSourceEmpty || (modalMaxQty !== null && parsedQty >= modalMaxQty)}
                  onClick={() => {
                    const next = parsedQty + 1;
                    setTransferQty(String(modalMaxQty !== null ? Math.min(modalMaxQty, next) : next));
                  }}
                  className="flex h-11 w-12 items-center justify-center rounded-xl border border-slate-200 text-lg font-bold active:bg-slate-100 disabled:opacity-40"
                >
                  +
                </button>
              </div>

              {isSourceEmpty && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">
                  当前所选来源库存为 0，无法操作（可切换其他来源或先入库/退房收脏）
                </p>
              )}
              {!isSourceEmpty && isOverLimit && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">
                  超出当前来源库存上限（最多 {modalMaxQty} {transferModal.item.unit}）
                </p>
              )}
            </div>

            <div className="mt-3">
              <label className="text-xs font-semibold text-slate-600">备注（可选）</label>
              <input
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder={
                  transferModal.item.category === 'linen'
                    ? '例如：送顺丰布草洗涤 / 红酒污渍无法洗净'
                    : '例如：采购补货 / 漏液破损'
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-teal-600"
              />
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setTransferModal(null)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600"
              >
                取消
              </button>
              <button
                type="button"
                disabled={!canSubmitTransfer}
                onClick={handleConfirmTransfer}
                className={`flex-1 rounded-xl py-2.5 text-sm font-semibold text-white disabled:opacity-40 ${
                  TRANSFER_META[transferModal.action].color
                }`}
              >
                确认登记
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Item Modal */}
      {editorModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-3 backdrop-blur-xs sm:items-center">
          <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editorModal.mode === 'create' ? '新增物资' : `编辑物资 · ${editorModal.item?.name}`}
              </h3>
              <button type="button" onClick={() => setEditorModal(null)} className="p-1 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-600">物资名称</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="如：浴巾、矿泉水、吹风机"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">单位</label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="条/瓶"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">分类</label>
                <div className="mt-1 grid grid-cols-3 gap-2">
                  {(['linen', 'consumable', 'equipment'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          category: cat,
                          dirty_qty: cat === 'linen' ? form.dirty_qty : '0',
                          washing_qty: cat === 'linen' ? form.washing_qty : '0',
                        })
                      }
                      className={`rounded-xl border py-2 text-xs font-semibold ${
                        form.category === cat
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-emerald-700">
                    {form.category === 'linen' ? '干净库存' : '仓库可用库存'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.clean_qty}
                    onChange={(e) => setForm({ ...form, clean_qty: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-rose-600">最低预警线</label>
                  <input
                    type="number"
                    min={0}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>

                {form.category === 'linen' && (
                  <>
                    <div>
                      <label className="text-xs font-semibold text-amber-700">待洗数量</label>
                      <input
                        type="number"
                        min={0}
                        value={form.dirty_qty}
                        onChange={(e) => setForm({ ...form, dirty_qty: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-indigo-700">送洗中数量</label>
                      <input
                        type="number"
                        min={0}
                        value={form.washing_qty}
                        onChange={(e) => setForm({ ...form, washing_qty: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                    </div>
                  </>
                )}

                <div className="col-span-2">
                  <label className="text-xs font-semibold text-slate-600">破损/报废累计</label>
                  <input
                    type="number"
                    min={0}
                    value={form.damaged_qty}
                    onChange={(e) => setForm({ ...form, damaged_qty: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600">规格/备注</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="规格、采购链接说明等"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2">
              {editorModal.mode === 'edit' && editorModal.item && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`确定删除物资「${editorModal.item!.name}」？对应房间内记录也会移除。`)) {
                      onDeleteItem(editorModal.item!.id);
                      setEditorModal(null);
                    }
                  }}
                  className="flex items-center justify-center rounded-xl border border-rose-200 px-3 py-2.5 text-rose-600 active:bg-rose-50"
                  title="删除"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditorModal(null)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveForm}
                className="flex-1 rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white active:bg-teal-800"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
