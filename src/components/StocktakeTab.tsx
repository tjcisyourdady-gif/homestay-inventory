import { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, History, RotateCcw } from 'lucide-react';
import {
  CATEGORY_LABELS,
  type ComputedItemStats,
  type InventoryItem,
  type ItemCategory,
  type StocktakeRecord,
} from '../types';

interface StocktakeTabProps {
  items: InventoryItem[];
  stocktakes: StocktakeRecord[];
  getItemStats: (itemId: string) => ComputedItemStats;
  onCommitStocktake: (
    title: string,
    drafts: Record<string, { clean_qty: number; dirty_qty: number; washing_qty: number }>
  ) => StocktakeRecord;
  onToast: (msg: string) => void;
}

type DraftMap = Record<string, { clean_qty: number; dirty_qty: number; washing_qty: number }>;

export function StocktakeTab({
  items,
  stocktakes,
  getItemStats,
  onCommitStocktake,
  onToast,
}: StocktakeTabProps) {
  const [mode, setMode] = useState<'count' | 'history'>('count');
  const [catFilter, setCatFilter] = useState<'all' | ItemCategory>('all');
  const [title, setTitle] = useState(() => {
    const d = new Date();
    return `${d.getMonth() + 1}月${d.getDate()}日 物资盘点`;
  });
  const [drafts, setDrafts] = useState<DraftMap>({});

  const resetDrafts = () => {
    const next: DraftMap = {};
    for (const item of items) {
      next[item.id] = {
        clean_qty: item.clean_qty,
        dirty_qty: item.dirty_qty,
        washing_qty: item.washing_qty,
      };
    }
    setDrafts(next);
  };

  useEffect(() => {
    setDrafts((prev) => {
      const next: DraftMap = { ...prev };
      for (const item of items) {
        if (!next[item.id]) {
          next[item.id] = {
            clean_qty: item.clean_qty,
            dirty_qty: item.dirty_qty,
            washing_qty: item.washing_qty,
          };
        }
      }
      return next;
    });
  }, [items]);

  const filteredItems = items.filter((i) => catFilter === 'all' || i.category === catFilter);

  const updateField = (itemId: string, field: 'clean_qty' | 'dirty_qty' | 'washing_qty', value: number) => {
    setDrafts((prev) => {
      const base = prev[itemId] ?? { clean_qty: 0, dirty_qty: 0, washing_qty: 0 };
      return {
        ...prev,
        [itemId]: { ...base, [field]: Math.max(0, value) },
      };
    });
  };

  const changedCount = filteredItems.reduce((acc, item) => {
    const d = drafts[item.id];
    if (!d) return acc;
    const changed =
      d.clean_qty !== item.clean_qty || d.dirty_qty !== item.dirty_qty || d.washing_qty !== item.washing_qty;
    return acc + (changed ? 1 : 0);
  }, 0);

  const handleSubmit = () => {
    const scopedDrafts: DraftMap = {};
    for (const item of filteredItems) {
      scopedDrafts[item.id] = drafts[item.id] ?? {
        clean_qty: item.clean_qty,
        dirty_qty: item.dirty_qty,
        washing_qty: item.washing_qty,
      };
    }
    const record = onCommitStocktake(title, scopedDrafts);
    onToast(`盘点完成：核对 ${record.total_checked} 项，平账 ${record.diff_count} 项`);
    setMode('history');
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Sub-mode Toggle */}
      <div className="grid grid-cols-2 rounded-xl bg-slate-200/70 p-1">
        <button
          type="button"
          onClick={() => setMode('count')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            mode === 'count' ? 'bg-white text-teal-800 shadow-2xs' : 'text-slate-600'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          开始实盘
        </button>
        <button
          type="button"
          onClick={() => setMode('history')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
            mode === 'history' ? 'bg-white text-teal-800 shadow-2xs' : 'text-slate-600'
          }`}
        >
          <History className="h-4 w-4" />
          盘点记录 ({stocktakes.length})
        </button>
      </div>

      {mode === 'count' ? (
        <>
          {/* Title & Filter */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="盘点单名称"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold outline-none focus:border-teal-600"
              />
              <button
                type="button"
                onClick={() => {
                  resetDrafts();
                  onToast('已重置为当前账面数');
                }}
                className="flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 active:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置
              </button>
            </div>

            <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
              {(['all', 'linen', 'consumable', 'equipment'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    catFilter === cat ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {cat === 'all' ? '全库盘点' : CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              提示：客房在用数由「房间」页实时汇总，此处直接核对布草间干净、待洗与送洗中实盘数即可自动算总数。
            </p>
          </div>

          {/* Count Cards */}
          <div className="space-y-2.5">
            {filteredItems.map((item) => {
              const stats = getItemStats(item.id);
              const d = drafts[item.id] ?? {
                clean_qty: item.clean_qty,
                dirty_qty: item.dirty_qty,
                washing_qty: item.washing_qty,
              };
              const expectedAll = item.clean_qty + item.dirty_qty + item.washing_qty + stats.inRoomQty;
              const actualAll = d.clean_qty + d.dirty_qty + d.washing_qty + stats.inRoomQty;
              const diff = actualAll - expectedAll;

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border bg-white p-3.5 shadow-xs ${
                    diff !== 0 ? 'border-amber-300' : 'border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{item.name}</h3>
                      <p className="text-[11px] text-slate-500">
                        客房在用 {stats.inRoomQty} {item.unit}（{stats.roomCount}间） · 实盘总计{' '}
                        <span className="font-bold text-teal-800">{actualAll}</span> {item.unit}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-xs font-bold ${
                        diff === 0
                          ? 'bg-emerald-50 text-emerald-700'
                          : diff > 0
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {diff === 0 ? '账实相符' : diff > 0 ? `盘盈 +${diff}` : `盘亏 ${diff}`}
                    </span>
                  </div>

                  {item.category === 'linen' ? (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {(
                        [
                          ['clean_qty', '干净库存', item.clean_qty, 'text-emerald-700'],
                          ['dirty_qty', '待洗', item.dirty_qty, 'text-amber-700'],
                          ['washing_qty', '送洗中', item.washing_qty, 'text-indigo-700'],
                        ] as const
                      ).map(([field, label, expected, labelColor]) => (
                        <div key={field} className="rounded-xl bg-slate-50 p-2">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className={`font-semibold ${labelColor}`}>{label}</span>
                            <span className="text-slate-400">账:{expected}</span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => updateField(item.id, field, d[field] - 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white font-bold active:bg-slate-100"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              value={d[field]}
                              onChange={(e) => updateField(item.id, field, parseInt(e.target.value, 10) || 0)}
                              className="w-10 bg-transparent text-center text-sm font-bold outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateField(item.id, field, d[field] + 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-700 font-bold text-white active:bg-teal-800"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                      <div>
                        <span className="text-xs font-semibold text-emerald-700">仓库可用实盘</span>
                        <span className="ml-2 text-[11px] text-slate-400">账面：{item.clean_qty} {item.unit}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateField(item.id, 'clean_qty', d.clean_qty - 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white font-bold active:bg-slate-100"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={d.clean_qty}
                          onChange={(e) => updateField(item.id, 'clean_qty', parseInt(e.target.value, 10) || 0)}
                          className="w-14 bg-transparent text-center text-base font-bold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateField(item.id, 'clean_qty', d.clean_qty + 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 font-bold text-white active:bg-teal-800"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sticky Confirm Button */}
          <div className="sticky bottom-2 pt-2">
            <button
              type="button"
              onClick={handleSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-700 py-3.5 text-sm font-bold text-white shadow-lg active:bg-teal-800"
            >
              <CheckCircle2 className="h-5 w-5" />
              确认平账并生成盘点单（{changedCount > 0 ? `${changedCount} 项有调整` : '全部相符'}）
            </button>
          </div>
        </>
      ) : (
        /* History List */
        <div className="space-y-3">
          {stocktakes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-400">
              还没有历史盘点单，点击「开始实盘」完成首次盘点
            </div>
          ) : (
            stocktakes.map((st) => (
              <div key={st.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{st.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      盘点人：{st.operator} · {new Date(st.created_at).toLocaleString('zh-CN')}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      st.diff_count > 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    核对 {st.total_checked} 项 · 调整 {st.diff_count} 项
                  </span>
                </div>

                <div className="mt-3 divide-y divide-slate-100 rounded-xl bg-slate-50 px-3 py-1">
                  {st.details.map((d) => (
                    <div key={d.item_id} className="flex items-center justify-between py-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-800">{d.item_name}</span>
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          净{d.actual_clean} / 房{d.in_room_qty} / 脏{d.actual_dirty} / 洗{d.actual_washing}
                        </span>
                      </div>
                      <span
                        className={`font-bold ${
                          d.diff_total === 0
                            ? 'text-emerald-600'
                            : d.diff_total > 0
                              ? 'text-blue-600'
                              : 'text-rose-600'
                        }`}
                      >
                        {d.diff_total === 0 ? '平' : d.diff_total > 0 ? `+${d.diff_total}` : d.diff_total}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
