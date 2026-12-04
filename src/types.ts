export type ItemCategory = 'linen' | 'consumable' | 'equipment';

export type RoomStatus = 'occupied' | 'vacant_clean' | 'vacant_dirty' | 'maintenance';

export type RoomStockCondition = 'good' | 'needs_replace' | 'missing';

export type LogAction =
  | 'restock'
  | 'checkout_dirty'
  | 'room_refill'
  | 'send_wash'
  | 'return_wash'
  | 'damage'
  | 'stocktake'
  | 'room_adjust'
  | 'manual_edit';

export interface InventoryItem {
  id: string;
  workspace_id: string;
  name: string;
  category: ItemCategory;
  unit: string;
  clean_qty: number; // 布草间/仓库干净可用数
  dirty_qty: number; // 待洗脏布草数
  washing_qty: number; // 送洗中（洗涤厂未归还）
  damaged_qty: number; // 破损/报废累计
  min_stock: number; // 干净库存最低预警阈值
  track_in_rooms: boolean; // 是否追踪各房间内数量
  notes: string;
  updated_at: string;
}

export interface Room {
  id: string;
  workspace_id: string;
  room_number: string;
  floor: string;
  room_type: string;
  status: RoomStatus;
  notes: string;
  updated_at: string;
}

export interface RoomStock {
  id: string; // `${room_id}__${item_id}`
  workspace_id: string;
  room_id: string;
  item_id: string;
  standard_qty: number; // 房间标配数量
  current_qty: number; // 房间当前实有数量
  condition: RoomStockCondition;
  updated_at: string;
}

export interface InventoryLog {
  id: string;
  workspace_id: string;
  item_id: string | null;
  item_name: string;
  room_id: string | null;
  room_number: string | null;
  action: LogAction;
  delta_summary: string;
  operator: string;
  note: string;
  created_at: string;
}

export interface StocktakeDetailItem {
  item_id: string;
  item_name: string;
  unit: string;
  expected_clean: number;
  actual_clean: number;
  expected_dirty: number;
  actual_dirty: number;
  expected_washing: number;
  actual_washing: number;
  in_room_qty: number;
  diff_total: number;
}

export interface StocktakeRecord {
  id: string;
  workspace_id: string;
  title: string;
  operator: string;
  total_checked: number;
  diff_count: number;
  details: StocktakeDetailItem[];
  created_at: string;
}

export interface AppSettings {
  operatorName: string;
  workspaceId: string;
  homestayName: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  autoCheckUpdate: boolean;
  useChinaMirror: boolean;
  githubRepo: string;
}

export type SyncStatus = 'local' | 'connecting' | 'synced' | 'syncing' | 'offline' | 'error';

export interface AppDataSnapshot {
  items: InventoryItem[];
  rooms: Room[];
  roomStocks: RoomStock[];
  logs: InventoryLog[];
  stocktakes: StocktakeRecord[];
}

export interface PendingMutation {
  id: string;
  table: 'homestay_items' | 'homestay_rooms' | 'homestay_room_stocks' | 'homestay_logs' | 'homestay_stocktakes';
  op: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ComputedItemStats {
  inRoomQty: number;
  roomCount: number;
  usableTotal: number; // clean + inRoom + dirty + washing
  grandTotal: number; // usableTotal + damaged
  isLowStock: boolean;
  shortage: number;
}

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  linen: '布草类',
  consumable: '易耗品',
  equipment: '客房设备',
};

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  occupied: '在住',
  vacant_clean: '空净',
  vacant_dirty: '待打扫',
  maintenance: '维修中',
};

export const ACTION_LABELS: Record<LogAction, string> = {
  restock: '采购入库',
  checkout_dirty: '退房收脏',
  room_refill: '客房补齐',
  send_wash: '送洗登记',
  return_wash: '洗净入库',
  damage: '报损登记',
  stocktake: '盘点平账',
  room_adjust: '房间调整',
  manual_edit: '台账调整',
};
