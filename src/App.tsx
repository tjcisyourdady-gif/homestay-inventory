import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BedDouble,
  ClipboardCheck,
  Cloud,
  CloudOff,
  Home,
  Package,
  RefreshCw,
  Settings,
  Sparkles,
} from 'lucide-react';
import { DashboardTab } from './components/DashboardTab';
import { InventoryTab } from './components/InventoryTab';
import { RoomsTab } from './components/RoomsTab';
import { SettingsTab } from './components/SettingsTab';
import { StocktakeTab } from './components/StocktakeTab';
import { UpdateModal } from './components/UpdateModal';
import { usePwaUpdate } from './lib/pwaUpdate';
import { checkGitHubReleaseUpdate, type ReleaseUpdateInfo } from './lib/updater';
import { useInventoryStore } from './store/useInventoryStore';

type TabKey = 'dashboard' | 'inventory' | 'rooms' | 'stocktake' | 'settings';

export default function App() {
  const store = useInventoryStore();
  const { hasPwaUpdate, applyPwaUpdate } = usePwaUpdate();

  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<ReleaseUpdateInfo | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const handleCheckUpdate = useCallback(
    async (silent = false) => {
      if (checkingUpdate) return;
      setCheckingUpdate(true);
      try {
        const info = await checkGitHubReleaseUpdate(store.settings.githubRepo, store.settings.useChinaMirror);
        if (info.hasUpdate) {
          setUpdateInfo(info);
        } else if (!silent) {
          showToast(`已是最新版本 v${info.currentVersion}`);
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? `检查更新失败：${err.message}` : '检查更新失败，请稍后重试');
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [checkingUpdate, showToast, store.settings.githubRepo, store.settings.useChinaMirror]
  );

  // Auto check GitHub Releases once on startup
  const didAutoCheckRef = useRef(false);
  useEffect(() => {
    if (didAutoCheckRef.current || !store.settings.autoCheckUpdate) return;
    didAutoCheckRef.current = true;
    const timer = setTimeout(() => {
      void handleCheckUpdate(true);
    }, 2200);
    return () => clearTimeout(timer);
  }, [handleCheckUpdate, store.settings.autoCheckUpdate]);

  const handleOpenRoom = useCallback((roomId: string) => {
    setSelectedRoomId(roomId);
    setActiveTab('rooms');
  }, []);

  const lowStockCount = store.data.items.filter((i) => store.getItemStats(i.id).isLowStock).length;

  const navItems: { key: TabKey; label: string; icon: typeof Home; badge?: number }[] = [
    { key: 'dashboard', label: '总览', icon: Home },
    { key: 'inventory', label: '物资', icon: Package, badge: lowStockCount > 0 ? lowStockCount : undefined },
    { key: 'rooms', label: '房间', icon: BedDouble },
    { key: 'stocktake', label: '盘点', icon: ClipboardCheck },
    { key: 'settings', label: '设置', icon: Settings },
  ];

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col bg-slate-50">
      {/* Top App Header */}
      <header className="safe-top sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 px-4 pb-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold tracking-tight text-slate-900">
              {store.settings.homestayName || '民宿物资盘点'}
            </h1>
            <p className="text-[11px] text-slate-500">
              操作人：{store.settings.operatorName} · {store.data.rooms.length}间客房 · {store.data.items.length}项物资
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (store.syncStatus === 'local') {
                setActiveTab('settings');
                showToast('在「设置」中配置云端同步，即可多手机实时共享');
              } else {
                void store.syncFromCloud().then(() => showToast('云端数据已同步'));
              }
            }}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
              store.syncStatus === 'synced'
                ? 'bg-emerald-50 text-emerald-700'
                : store.syncStatus === 'syncing' || store.syncStatus === 'connecting'
                  ? 'bg-teal-50 text-teal-700'
                  : store.syncStatus === 'error'
                    ? 'bg-rose-50 text-rose-700'
                    : store.syncStatus === 'offline'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
            }`}
          >
            {store.syncStatus === 'syncing' || store.syncStatus === 'connecting' ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : store.syncStatus === 'local' || store.syncStatus === 'offline' ? (
              <CloudOff className="h-3.5 w-3.5" />
            ) : (
              <Cloud className="h-3.5 w-3.5" />
            )}
            <span>
              {store.syncStatus === 'synced' && '云端已同步'}
              {store.syncStatus === 'syncing' && '同步中'}
              {store.syncStatus === 'connecting' && '连接中'}
              {store.syncStatus === 'offline' && `离线(${store.pendingCount})`}
              {store.syncStatus === 'error' && '同步异常'}
              {store.syncStatus === 'local' && '本地模式'}
            </span>
          </button>
        </div>

        {/* PWA Instant Refresh Banner */}
        {hasPwaUpdate && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-teal-700 px-3 py-2 text-xs text-white">
            <span className="flex items-center gap-1.5 font-medium">
              <Sparkles className="h-4 w-4 text-amber-300" />
              新版本已准备就绪，刷新立即生效
            </span>
            <button
              type="button"
              onClick={applyPwaUpdate}
              className="rounded-lg bg-white px-2.5 py-1 font-bold text-teal-800 active:bg-teal-50"
            >
              立即更新
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-3.5 pt-3.5 pb-20">
        {activeTab === 'dashboard' && (
          <DashboardTab
            items={store.data.items}
            rooms={store.data.rooms}
            logs={store.data.logs}
            getItemStats={store.getItemStats}
            onNavigate={(tab) => setActiveTab(tab)}
            onQuickRestock={(itemId, qty) => {
              store.transferItemStatus(itemId, 'restock', qty, '首页预警快速补货');
              showToast(`已快速入库 +${qty}`);
            }}
            onOpenRoom={handleOpenRoom}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryTab
            items={store.data.items}
            rooms={store.data.rooms}
            roomStocks={store.data.roomStocks}
            getItemStats={store.getItemStats}
            onAddItem={(input) => {
              store.addItem(input);
              showToast(`已新增物资「${input.name}」`);
            }}
            onUpdateItem={(id, patch, note) => {
              store.updateItem(id, patch, note);
              showToast('物资信息已更新');
            }}
            onDeleteItem={(id) => {
              store.deleteItem(id);
              showToast('已删除物资');
            }}
            onTransfer={(id, action, qty, note) => {
              store.transferItemStatus(id, action, qty, note);
              showToast('状态流转已登记');
            }}
            onOpenRoom={handleOpenRoom}
          />
        )}

        {activeTab === 'rooms' && (
          <RoomsTab
            rooms={store.data.rooms}
            items={store.data.items}
            roomStocks={store.data.roomStocks}
            selectedRoomId={selectedRoomId}
            onSelectRoom={setSelectedRoomId}
            onAddRoom={store.addRoom}
            onUpdateRoom={store.updateRoom}
            onDeleteRoom={store.deleteRoom}
            onAdjustRoomStock={store.adjustRoomStock}
            onCheckoutDirty={store.checkoutRoomDirty}
            onRefillStandard={store.refillRoomToStandard}
            onToast={showToast}
          />
        )}

        {activeTab === 'stocktake' && (
          <StocktakeTab
            items={store.data.items}
            stocktakes={store.data.stocktakes}
            getItemStats={store.getItemStats}
            onCommitStocktake={store.commitStocktake}
            onToast={showToast}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={store.settings}
            data={store.data}
            syncStatus={store.syncStatus}
            syncError={store.syncError}
            lastSyncedAt={store.lastSyncedAt}
            pendingCount={store.pendingCount}
            checkingUpdate={checkingUpdate}
            onUpdateSettings={store.updateSettings}
            onSyncNow={async () => {
              await store.syncFromCloud();
              showToast('云端拉取完成');
            }}
            onPushLocalToCloud={store.pushLocalToCloud}
            onCheckUpdate={() => handleCheckUpdate(false)}
            onImportSnapshot={store.importSnapshot}
            onResetDemo={store.resetToDemoData}
            onToast={showToast}
          />
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="safe-bottom fixed right-0 bottom-0 left-0 z-30 mx-auto max-w-lg border-t border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="grid grid-cols-5">
          {navItems.map((nav) => {
            const Icon = nav.icon;
            const active = activeTab === nav.key;
            return (
              <button
                key={nav.key}
                type="button"
                onClick={() => {
                  if (nav.key === 'rooms' && activeTab === 'rooms') {
                    setSelectedRoomId(null);
                  }
                  setActiveTab(nav.key);
                }}
                className={`relative flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold transition ${
                  active ? 'text-teal-700' : 'text-slate-400 active:text-slate-600'
                }`}
              >
                <div className="relative">
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
                  {nav.badge !== undefined && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {nav.badge}
                    </span>
                  )}
                </div>
                <span className="mt-0.5">{nav.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md justify-center">
          <div className="rounded-xl bg-slate-900/92 px-4 py-2.5 text-center text-xs font-medium text-white shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* GitHub Release Update Modal */}
      {updateInfo && (
        <UpdateModal
          info={updateInfo}
          useChinaMirror={store.settings.useChinaMirror}
          onClose={() => setUpdateInfo(null)}
        />
      )}
    </div>
  );
}
