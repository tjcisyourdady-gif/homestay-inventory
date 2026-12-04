import { useState } from 'react';
import { CheckCircle2, Download, ExternalLink, RefreshCw, ShieldAlert, Sparkles, X } from 'lucide-react';
import {
  downloadAndInstallApkInApp,
  formatFileSize,
  formatSpeed,
  installCachedApkInApp,
  openExternalDownload,
  supportsInAppApkUpdate,
  type ApkDownloadProgress,
  type ReleaseUpdateInfo,
} from '../lib/updater';

interface UpdateModalProps {
  info: ReleaseUpdateInfo;
  useChinaMirror: boolean;
  onClose: () => void;
}

export function UpdateModal({ info, useChinaMirror, onClose }: UpdateModalProps) {
  const inAppSupported = supportsInAppApkUpdate() && info.apkUrls.length > 0;
  const primaryBrowserUrl = useChinaMirror && info.mirrorApkUrl ? info.mirrorApkUrl : info.directApkUrl;

  const [phase, setPhase] = useState<'idle' | 'downloading' | 'needs_permission' | 'installing' | 'error'>('idle');
  const [progress, setProgress] = useState<ApkDownloadProgress>({
    progress: 0,
    downloadedBytes: 0,
    totalBytes: info.apkSizeBytes ?? -1,
    message: '准备下载...',
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleInAppUpdate = async () => {
    if (phase === 'downloading') return;
    setPhase('downloading');
    setErrorMsg(null);
    setProgress({
      progress: 0,
      downloadedBytes: 0,
      totalBytes: info.apkSizeBytes ?? -1,
      message: '正在连接更新服务器...',
    });

    try {
      const result = await downloadAndInstallApkInApp(info.apkUrls, info.apkFileName, (p) => {
        setProgress(p);
      });
      if (result.status === 'needs_permission') {
        setPhase('needs_permission');
      } else {
        setPhase('installing');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '应用内下载失败，请尝试备用浏览器下载');
      setPhase('error');
    }
  };

  const handleRetryInstallCached = async () => {
    setErrorMsg(null);
    try {
      const result = await installCachedApkInApp(info.apkFileName);
      if (result.status === 'needs_permission') {
        setPhase('needs_permission');
      } else {
        setPhase('installing');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '拉起安装失败，请重新下载');
      setPhase('error');
    }
  };

  const percentDisplay = progress.progress >= 0 ? `${progress.progress}%` : '下载中...';
  const totalBytesForDisplay = progress.totalBytes > 0 ? progress.totalBytes : info.apkSizeBytes;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">发现新版本 v{info.latestVersion}</h3>
              <p className="text-xs text-slate-500">
                当前版本 v{info.currentVersion}
                {info.apkSizeBytes ? ` · 安装包 ${formatFileSize(info.apkSizeBytes)}` : ''}
              </p>
            </div>
          </div>
          {phase !== 'downloading' && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 active:bg-slate-100"
              aria-label="关闭"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="mt-4 max-h-44 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
          {info.releaseNotes}
        </div>

        {/* In-App Download Progress Area */}
        {phase === 'downloading' && (
          <div className="mt-4 rounded-xl border border-teal-100 bg-teal-50/60 p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-teal-900">
              <span className="flex items-center gap-1.5">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                {progress.message}
              </span>
              <span>{percentDisplay}</span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-teal-100">
              <div
                className="h-full rounded-full bg-teal-700 transition-all duration-200"
                style={{ width: `${Math.max(progress.progress >= 0 ? progress.progress : 15, 5)}%` }}
              />
            </div>
            {progress.downloadedBytes > 0 && (
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-teal-700">
                <span>
                  已下载 {formatFileSize(progress.downloadedBytes)}
                  {totalBytesForDisplay ? ` / ${formatFileSize(totalBytesForDisplay)}` : ''}
                </span>
                {progress.speedBytesPerSec ? (
                  <span className="font-semibold">{formatSpeed(progress.speedBytesPerSec)}</span>
                ) : null}
              </div>
            )}
          </div>
        )}

        {phase === 'needs_permission' && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
              安装包已下载完成，需开启一次安装权限
            </div>
            <p className="mt-1">
              请在系统设置中打开「允许来自此来源的应用」开关，返回本页面后点下方按钮即可直接安装（无需重新下载）。
            </p>
          </div>
        )}

        {phase === 'installing' && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            已拉起系统安装器，请点击「更新 / 安装」完成升级。
          </div>
        )}

        {phase === 'error' && errorMsg && (
          <div className="mt-4 rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{errorMsg}</div>
        )}

        <div className="mt-4 flex flex-col gap-2">
          {inAppSupported ? (
            <>
              {phase === 'needs_permission' || phase === 'installing' ? (
                <button
                  type="button"
                  onClick={() => void handleRetryInstallCached()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white active:bg-teal-800"
                >
                  <Download className="h-4 w-4" />
                  立即安装新版 v{info.latestVersion}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={phase === 'downloading'}
                  onClick={() => void handleInAppUpdate()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white active:bg-teal-800 disabled:opacity-60"
                >
                  <Download className="h-4 w-4" />
                  {phase === 'downloading'
                    ? '正在应用内下载更新...'
                    : phase === 'error'
                      ? '重试应用内更新'
                      : '立即更新（应用内直接下载安装）'}
                </button>
              )}

              {phase === 'error' && primaryBrowserUrl && (
                <button
                  type="button"
                  onClick={() => void openExternalDownload(primaryBrowserUrl)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 active:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  备用：使用系统浏览器下载 APK
                </button>
              )}
            </>
          ) : primaryBrowserUrl ? (
            <button
              type="button"
              onClick={() => void openExternalDownload(primaryBrowserUrl)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white active:bg-teal-800"
            >
              <Download className="h-4 w-4" />
              下载安卓安装包 APK
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void openExternalDownload(info.htmlUrl)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white active:bg-teal-800"
            >
              <ExternalLink className="h-4 w-4" />
              前往 GitHub 查看更新
            </button>
          )}

          {phase !== 'downloading' && (
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl py-2 text-xs font-medium text-slate-500 active:bg-slate-100"
            >
              稍后再说
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
