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
  onTransfer: (
    itemId: string,
    action: 'restock' | 'send_wash' | 'return_wash' | 'damage_from_clean' | 'damage_from_dirty' | 'mark_dirty',
    qty: number,
    note?: string
  ) => void;
  onOpenRoom: (roomId: string) => void;
}

type TransferAction = 'restock' | 'send_wash' | 'return_wash' | 'damage_from_clean' | 'damage_from_dirty' | 'mark_dirty';

const TRANSFER_LABELS: Record<TransferAction, { title: string; desc: string; color: string }> = {
  restock: { title: '采购/补充入库', desc: '增加布草间干净可用库存', color: 'bg-emerald-600' },
  send_wash: { title: '送洗登记', desc: '从待洗转入送洗中（洗涤厂交接）', color: 'bg-indigo-600' },
  return_wash: { title: '洗净入库', desc: '洗涤厂送回，从送洗中转入干净可用', color: 'bg-teal-700' },
  mark_dirty: { title: '登记脏布草', desc: '从干净转入待洗（或新增待洗）', color: 'bg-amber-600' },
  damage_from_clean: { title: '干净库存报损', desc: '扣减干净库存并计入报损累计', color: 'bg-rose-600' },
  damage_from_dirty: { title: '待洗布草报损', desc: '发现无法洗净/破损，从待洗转报损', color: 'bg-rose-600' },
};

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
}: InventoryTabProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ItemCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [transferModal, setTransferModal] = useState<{ item: InventoryItem; action: TransferAction } | null>(null);
  const [transferQty, setTransferQty] = useState('2');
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
      dirty_qty: String(item.dirty_qty),
      washing_qty: String(item.washing_qty),
      damaged_qty: String(item.damaged_qty),
      min_stock: String(item.min_stock),
      track_in_rooms: item.track_in_rooms,
      notes: item.notes,
    });
    setEditorModal({ mode: 'edit', item });
  };

  const handleSaveForm = () => {
    if (!form.name.trim()) return;
    const payload = {
      name: form.name.trim(),
      category: form.category,
      unit: form.unit.trim() || '件',
      clean_qty: Math.max(0, parseInt(form.clean_qty, 10) || 0),
      dirty_qty: Math.max(0, parseInt(form.dirty_qty, 10) || 0),
      washing_qty: Math.max(0, parseInt(form.washing_qty, 10) || 0),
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

  const openTransfer = (item: InventoryItem, action: TransferAction) => {
    let defaultQty = 2;
    if (action === 'send_wash' && item.dirty_qty > 0) defaultQty = item.dirty_qty;
    if (action === 'return_wash' && item.washing_qty > 0) defaultQty = item.washing_qty;
    if (action === 'restock') defaultQty = 10;
    if (action === 'damage_from_clean' || action === 'damage_from_dirty') defaultQty = 1;
    setTransferQty(String(defaultQty));
    setTransferNote('');
    setTransferModal({ item, action });
  };

  const handleConfirmTransfer = () => {
    if (!transferModal) return;
    const qty = parseInt(transferQty, 10) || 0;
    if (qty <= 0) return;
    onTransfer(transferModal.item.id, transferModal.action, qty, transferNote.trim());
    setTransferModal(null);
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

                {/* Status Pills */}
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
                  {item.category === 'linen' && (
                    <>
                      <button
                        type="button"
                        onClick={() => openTransfer(item, 'send_wash')}
                        className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 active:bg-indigo-100"
                      >
                        <Droplets className="h-3.5 w-3.5" />
                        送洗
                      </button>
                      <button
                        type="button"
                        onClick={() => openTransfer(item, 'return_wash')}
                        className="flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 active:bg-teal-100"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        洗回
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openTransfer(item, item.dirty_qty > 0 ? 'damage_from_dirty' : 'damage_from_clean')}
                    className="flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 active:bg-rose-100"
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
                  {transferModal.item.name} · {TRANSFER_LABELS[transferModal.action].title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{TRANSFER_LABELS[transferModal.action].desc}</p>
              </div>
              <button type="button" onClick={() => setTransferModal(null)} className="p-1 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {transferModal.action.startsWith('damage') && (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setTransferModal({ ...transferModal, action: 'damage_from_clean' })}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'damage_from_clean'
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  从干净报损 ({transferModal.item.clean_qty})
                </button>
                <button
                  type="button"
                  onClick={() => setTransferModal({ ...transferModal, action: 'damage_from_dirty' })}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold ${
                    transferModal.action === 'damage_from_dirty'
                      ? 'border-rose-600 bg-rose-50 text-rose-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  从待洗报损 ({transferModal.item.dirty_qty})
                </button>
              </div>
            )}

            <div className="mt-4">
              <label className="text-xs font-semibold text-slate-600">数量（{transferModal.item.unit}）</label>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTransferQty(String(Math.max(1, (parseInt(transferQty, 10) || 1) - 1)))}
                  className="flex h-11 w-12 items-center justify-center rounded-xl border border-slate-200 text-lg font-bold active:bg-slate-100"
                >
                  -
                </button>
                <input
                  type="number"
                  min={1}
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  className="h-11 flex-1 rounded-xl border border-slate-200 text-center text-lg font-bold outline-none focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setTransferQty(String((parseInt(transferQty, 10) || 0) + 1))}
                  className="flex h-11 w-12 items-center justify-center rounded-xl border border-slate-200 text-lg font-bold active:bg-slate-100"
                >
                  +
                </button>
              </div>
            </div>

            <div className="mt-3">
              <label className="text-xs font-semibold text-slate-600">备注（可选，如洗涤厂/破损原因）</label>
              <input
                type="text"
                value={transferNote}
                onChange={(e) => setTransferNote(e.target.value)}
                placeholder="例如：送顺丰布草洗涤 / 红酒污渍无法洗净"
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
                onClick={handleConfirmTransfer}
                className={`flex-1 rounded-xl py-2.5 text-sm font-semibold text-white ${TRANSFER_LABELS[transferModal.action].color}`}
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
                    placeholder="如：浴巾、洗发水"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">单位</label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="条/套"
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
                      onClick={() => setForm({ ...form, category: cat })}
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
                  <label className="text-xs font-semibold text-emerald-700">干净库存</label>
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
