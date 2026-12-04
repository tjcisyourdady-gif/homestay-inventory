import { useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  RefreshCw,
  Share2,
  Smartphone,
  Upload,
  User,
} from 'lucide-react';
import {
  exportInventoryCsv,
  exportJsonBackup,
  exportLogsCsv,
  exportRoomsCsv,
  parseJsonBackup,
} from '../lib/export';
import {
  decodeShareConfig,
  encodeShareConfig,
  isCloudConfigured,
  testCloudConnection,
} from '../lib/supabaseSync';
import { getAppVersion, getRuntimePlatform } from '../lib/updater';
import type { AppDataSnapshot, AppSettings, SyncStatus } from '../types';
import sqlSchemaRaw from '../../supabase/schema.sql?raw';

interface SettingsTabProps {
  settings: AppSettings;
  data: AppDataSnapshot;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: string | null;
  pendingCount: number;
  checkingUpdate: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSyncNow: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onImportSnapshot: (snapshot: AppDataSnapshot) => void;
  onResetDemo: () => void;
  onToast: (msg: string) => void;
}

export function SettingsTab({
  settings,
  data,
  syncStatus,
  syncError,
  lastSyncedAt,
  pendingCount,
  checkingUpdate,
  onUpdateSettings,
  onSyncNow,
  onPushLocalToCloud,
  onCheckUpdate,
  onImportSnapshot,
  onResetDemo,
  onToast,
}: SettingsTabProps) {
  const [urlInput, setUrlInput] = useState(settings.supabaseUrl);
  const [keyInput, setKeyInput] = useState(settings.supabaseAnonKey);
  const [wsInput, setWsInput] = useState(settings.workspaceId);
  const [testing, setTesting] = useState(false);
  const [shareImportText, setShareImportText] = useState('');
  const [showSql, setShowSql] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const platform = getRuntimePlatform();
  const platformLabel =
    platform === 'android-apk' ? 'Android 原生 APK' : platform === 'ios-native' ? 'iOS 原生' : 'PWA 跨端网页版';
  const configured = isCloudConfigured(settings);

  const handleSaveCloud = async () => {
    const cleanUrl = urlInput.trim();
    const cleanKey = keyInput.trim();
    const cleanWs = wsInput.trim() || 'default';
    onUpdateSettings({
      supabaseUrl: cleanUrl,
      supabaseAnonKey: cleanKey,
      workspaceId: cleanWs,
    });
    if (cleanUrl && cleanKey) {
      setTesting(true);
      const res = await testCloudConnection(cleanUrl, cleanKey);
      setTesting(false);
      onToast(res.message);
    } else {
      onToast('已切换为本地模式');
    }
  };

  const handleCopyShareCode = async () => {
    if (!configured) {
      onToast('请先保存云端同步配置再生成口令');
      return;
    }
    const code = encodeShareConfig({
      homestayName: settings.homestayName,
      workspaceId: settings.workspaceId,
      supabaseUrl: settings.supabaseUrl,
      supabaseAnonKey: settings.supabaseAnonKey,
    });
    try {
      await navigator.clipboard.writeText(code);
      onToast('已复制门店同步口令！发给微信群让保洁/管家一键导入即可');
    } catch {
      window.prompt('请长按复制下方门店同步口令：', code);
    }
  };

  const handleImportShareCode = () => {
    if (!shareImportText.trim()) return;
    try {
      const cfg = decodeShareConfig(shareImportText);
      setUrlInput(cfg.supabaseUrl);
      setKeyInput(cfg.supabaseAnonKey);
      setWsInput(cfg.workspaceId);
      onUpdateSettings({
        homestayName: cfg.homestayName,
        workspaceId: cfg.workspaceId,
        supabaseUrl: cfg.supabaseUrl,
        supabaseAnonKey: cfg.supabaseAnonKey,
      });
      setShareImportText('');
      onToast(`已接入「${cfg.homestayName}」云端实时同步！`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '口令格式无效');
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(sqlSchemaRaw);
      onToast('已复制建表 SQL，去 Supabase SQL Editor 粘贴运行即可');
    } catch {
      setShowSql(true);
    }
  };

  const handleJsonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const snapshot = parseJsonBackup(text);
      onImportSnapshot(snapshot);
      onToast('备份数据已成功恢复');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '备份恢复失败');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Homestay & Operator Info */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-slate-900">
          <User className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-bold">门店与操作人</h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs font-semibold text-slate-600">民宿名称</label>
            <input
              type="text"
              value={settings.homestayName}
              onChange={(e) => onUpdateSettings({ homestayName: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">当前操作人</label>
            <input
              type="text"
              value={settings.operatorName}
              onChange={(e) => onUpdateSettings({ operatorName: e.target.value })}
              placeholder="如：店长 / 张阿姨"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
          </div>
        </div>
      </section>

      {/* Cloud Sync (Supabase) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-900">
            {configured ? <Cloud className="h-4 w-4 text-teal-700" /> : <CloudOff className="h-4 w-4 text-slate-400" />}
            <h2 className="text-sm font-bold">多手机云端实时同步（Supabase）</h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              syncStatus === 'synced'
                ? 'bg-emerald-100 text-emerald-700'
                : syncStatus === 'error'
                  ? 'bg-rose-100 text-rose-700'
                  : syncStatus === 'offline'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-100 text-slate-600'
            }`}
          >
            {syncStatus === 'synced' && '已实时同步'}
            {syncStatus === 'syncing' && '同步中...'}
            {syncStatus === 'connecting' && '连接中...'}
            {syncStatus === 'offline' && `离线暂存 (${pendingCount})`}
            {syncStatus === 'error' && '同步异常'}
            {syncStatus === 'local' && '本地单机模式'}
          </span>
        </div>

        {syncError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">{syncError}</p>}
        {lastSyncedAt && (
          <p className="text-[11px] text-slate-400">
            最近云端同步：{new Date(lastSyncedAt).toLocaleString('zh-CN')}
          </p>
        )}

        {/* Quick Share Code Import for Staff */}
        <div className="rounded-xl bg-teal-50/70 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 text-xs font-bold text-teal-900">
              <KeyRound className="h-3.5 w-3.5" />
              员工手机快捷接入（门店口令）
            </span>
            {configured && (
              <button
                type="button"
                onClick={() => void handleCopyShareCode()}
                className="flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white active:bg-teal-800"
              >
                <Share2 className="h-3 w-3" />
                生成并复制口令
              </button>
            )}
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={shareImportText}
              onChange={(e) => setShareImportText(e.target.value)}
              placeholder="粘贴老板发来的 HOMESTAY-SYNC:... 口令"
              className="flex-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-teal-600"
            />
            <button
              type="button"
              onClick={handleImportShareCode}
              className="shrink-0 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white active:bg-slate-900"
            >
              导入
            </button>
          </div>
        </div>

        {/* Manual Supabase Fields */}
        <div className="space-y-2">
          <div>
            <label className="text-xs font-semibold text-slate-600">门店编号（Workspace ID）</label>
            <input
              type="text"
              value={wsInput}
              onChange={(e) => setWsInput(e.target.value)}
              placeholder="default（多门店可设不同编号，如 shop-a）"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Supabase Project URL</label>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://xxxx.supabase.co"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">Supabase Anon Public Key</label>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="eyJhbGciOi..."
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-teal-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleSaveCloud()}
            className="rounded-xl bg-teal-700 py-2.5 text-xs font-semibold text-white active:bg-teal-800 disabled:opacity-50"
          >
            {testing ? '检测连接中...' : '保存并测试连接'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopySql()}
            className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 active:bg-slate-50"
          >
            <Copy className="h-3.5 w-3.5" />
            复制建表 SQL
          </button>
        </div>

        {configured && (
          <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => void onSyncNow()}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-700 active:bg-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              立即从云端拉取
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await onPushLocalToCloud();
                  onToast('已将本机全部数据推送覆盖到云端');
                } catch {
                  onToast('上传失败，请检查网络连接');
                }
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-700 active:bg-slate-200"
            >
              <Upload className="h-3.5 w-3.5" />
              推送本机到云端
            </button>
          </div>
        )}

        {showSql && (
          <div className="rounded-xl bg-slate-900 p-3 text-[11px] text-slate-200">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold text-teal-300">supabase/schema.sql</span>
              <button type="button" onClick={() => setShowSql(false)} className="text-slate-400">
                收起
              </button>
            </div>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap">{sqlSchemaRaw}</pre>
          </div>
        )}
      </section>

      {/* GitHub Auto-Update */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-900">
            <Smartphone className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-bold">版本与 GitHub 自动更新</h2>
          </div>
          <span className="rounded-lg bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-800">
            v{getAppVersion()}
          </span>
        </div>

        <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600 space-y-1">
          <p>
            运行形态：<span className="font-semibold text-slate-800">{platformLabel}</span>
          </p>
          <p>
            更新仓库：<span className="font-mono text-slate-800">{settings.githubRepo}</span>
          </p>
          <p className="text-[11px] text-slate-400">
            {platform === 'android-apk'
              ? '启动时自动查询 GitHub Releases 最新版本，可一键通过国内加速通道下载新版 APK 安装。'
              : 'iOS / 网页端通过 GitHub Pages 自动部署，有新版本时顶部自动提示一键刷新生效。'}
          </p>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">启动时自动检查 GitHub 新版本</span>
          <input
            type="checkbox"
            checked={settings.autoCheckUpdate}
            onChange={(e) => onUpdateSettings({ autoCheckUpdate: e.target.checked })}
            className="h-4 w-4 accent-teal-700"
          />
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700">国内加速镜像下载 APK（gh-proxy）</span>
          <input
            type="checkbox"
            checked={settings.useChinaMirror}
            onChange={(e) => onUpdateSettings({ useChinaMirror: e.target.checked })}
            className="h-4 w-4 accent-teal-700"
          />
        </div>

        <button
          type="button"
          disabled={checkingUpdate}
          onClick={() => void onCheckUpdate()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white active:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
          {checkingUpdate ? '正在检查 GitHub Releases...' : '立即检查新版本'}
        </button>
      </section>

      {/* Export & Backup */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-2.5">
        <div className="flex items-center gap-2 text-slate-900">
          <Database className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-bold">报表导出与数据备份</h2>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              exportInventoryCsv(data.items, data.rooms, data.roomStocks, settings.homestayName);
              onToast('已导出物资总表 CSV（Excel可直接打开）');
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 active:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            导出物资总表
          </button>
          <button
            type="button"
            onClick={() => {
              exportRoomsCsv(data.rooms, data.items, data.roomStocks, settings.homestayName);
              onToast('已导出房间明细 CSV');
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 active:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-blue-600" />
            导出房间明细
          </button>
          <button
            type="button"
            onClick={() => {
              exportLogsCsv(data.logs, settings.homestayName);
              onToast('已导出操作流水 CSV');
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 active:bg-slate-50"
          >
            <Download className="h-4 w-4 text-slate-600" />
            导出变更流水
          </button>
          <button
            type="button"
            onClick={() => {
              exportJsonBackup(data, settings.homestayName);
              onToast('已导出 JSON 完整备份');
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 active:bg-slate-50"
          >
            <Download className="h-4 w-4 text-teal-700" />
            JSON 全量备份
          </button>
        </div>

        <div className="flex gap-2 pt-1">
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleJsonFileChange} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-700 active:bg-slate-200"
          >
            从 JSON 备份恢复
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('确定恢复为内置民宿示例数据？当前本地修改将被覆盖。')) {
                onResetDemo();
                onToast('已恢复示例数据');
              }
            }}
            className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 active:bg-rose-50"
          >
            恢复示例
          </button>
        </div>
      </section>
    </div>
  );
}
