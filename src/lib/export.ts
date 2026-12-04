import {
  ACTION_LABELS,
  CATEGORY_LABELS,
  ROOM_STATUS_LABELS,
  type AppDataSnapshot,
  type InventoryItem,
  type InventoryLog,
  type Room,
  type RoomStock,
} from '../types';

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function dateStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export function exportInventoryCsv(
  items: InventoryItem[],
  rooms: Room[],
  roomStocks: RoomStock[],
  homestayName: string
): void {
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const header = [
    '物资名称',
    '分类',
    '单位',
    '在册总数(不含报废)',
    '干净可用',
    '客房在用合计',
    '待洗',
    '送洗中',
    '破损/报废累计',
    '安全预警线',
    '库存状态',
    '各房间分布明细',
    '备注',
  ];

  const rows = items.map((item) => {
    const stocks = roomStocks.filter((s) => s.item_id === item.id && s.current_qty > 0);
    const inRoomQty = stocks.reduce((sum, s) => sum + s.current_qty, 0);
    const usableTotal = item.clean_qty + inRoomQty + item.dirty_qty + item.washing_qty;
    const roomDetail = stocks
      .map((s) => `${roomMap.get(s.room_id)?.room_number ?? s.room_id}:${s.current_qty}${item.unit}`)
      .join(' / ');
    const warn = item.clean_qty < item.min_stock ? '库存不足' : '正常';

    return [
      item.name,
      CATEGORY_LABELS[item.category],
      item.unit,
      usableTotal,
      item.clean_qty,
      inRoomQty,
      item.category === 'linen' ? item.dirty_qty : '-',
      item.category === 'linen' ? item.washing_qty : '-',
      item.damaged_qty,
      item.min_stock,
      warn,
      roomDetail || '无',
      item.notes,
    ].map(escapeCsvCell);
  });

  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadTextFile(`${homestayName}_物资总表_${dateStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportRoomsCsv(
  rooms: Room[],
  items: InventoryItem[],
  roomStocks: RoomStock[],
  homestayName: string
): void {
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const header = ['房间号', '楼层', '房型', '房间状态', '物资名称', '当前数量', '标配数量', '差额', '物品状态'];
  const rows: string[][] = [];

  for (const room of rooms) {
    const stocks = roomStocks.filter((s) => s.room_id === room.id);
    if (stocks.length === 0) {
      rows.push([room.room_number, room.floor, room.room_type, ROOM_STATUS_LABELS[room.status], '-', '0', '0', '0', '-']);
      continue;
    }
    for (const s of stocks) {
      const item = itemMap.get(s.item_id);
      if (!item) continue;
      const condLabel = s.condition === 'good' ? '正常' : s.condition === 'needs_replace' ? '需更换' : '缺失';
      rows.push([
        room.room_number,
        room.floor,
        room.room_type,
        ROOM_STATUS_LABELS[room.status],
        item.name,
        String(s.current_qty),
        String(s.standard_qty),
        String(s.current_qty - s.standard_qty),
        condLabel,
      ]);
    }
  }

  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\r\n');
  downloadTextFile(`${homestayName}_房间物资明细_${dateStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportLogsCsv(logs: InventoryLog[], homestayName: string): void {
  const header = ['时间', '操作类型', '物资', '房间号', '变动明细', '操作人', '备注'];
  const rows = logs.map((l) =>
    [
      new Date(l.created_at).toLocaleString('zh-CN'),
      ACTION_LABELS[l.action] ?? l.action,
      l.item_name,
      l.room_number ?? '-',
      l.delta_summary,
      l.operator,
      l.note,
    ].map(escapeCsvCell)
  );
  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  downloadTextFile(`${homestayName}_操作流水_${dateStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportJsonBackup(snapshot: AppDataSnapshot, homestayName: string): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    homestayName,
    data: snapshot,
  };
  downloadTextFile(
    `${homestayName}_完整备份_${dateStamp()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;'
  );
}

export function parseJsonBackup(text: string): AppDataSnapshot {
  const parsed = JSON.parse(text) as { data?: Partial<AppDataSnapshot> } & Partial<AppDataSnapshot>;
  const root = parsed.data ?? parsed;
  if (!Array.isArray(root.items) || !Array.isArray(root.rooms) || !Array.isArray(root.roomStocks)) {
    throw new Error('备份文件格式不正确，缺少 items / rooms / roomStocks');
  }
  return {
    items: root.items,
    rooms: root.rooms,
    roomStocks: root.roomStocks,
    logs: Array.isArray(root.logs) ? root.logs : [],
    stocktakes: Array.isArray(root.stocktakes) ? root.stocktakes : [],
  };
}
