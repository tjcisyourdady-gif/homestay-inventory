import { Download, ExternalLink, Sparkles, X } from 'lucide-react';
import { formatFileSize, openExternalDownload, type ReleaseUpdateInfo } from '../lib/updater';

interface UpdateModalProps {
  info: ReleaseUpdateInfo;
  useChinaMirror: boolean;
  onClose: () => void;
}

export function UpdateModal({ info, useChinaMirror, onClose }: UpdateModalProps) {
  const primaryApkUrl = useChinaMirror && info.mirrorApkUrl ? info.mirrorApkUrl : info.directApkUrl;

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
                {info.apkSizeBytes ? ` · APK ${formatFileSize(info.apkSizeBytes)}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 active:bg-slate-100"
            aria-label="关闭"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 max-h-48 overflow-y-auto rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
          {info.releaseNotes}
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {primaryApkUrl ? (
            <>
              <button
                type="button"
                onClick={() => void openExternalDownload(primaryApkUrl)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white active:bg-teal-800"
              >
                <Download className="h-4 w-4" />
                {useChinaMirror ? '下载新版 APK（国内加速通道）' : '下载新版 APK'}
              </button>
              {useChinaMirror && info.directApkUrl && (
                <button
                  type="button"
                  onClick={() => void openExternalDownload(info.directApkUrl!)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-700 active:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  备用：GitHub 直连下载 APK
                </button>
              )}
            </>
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
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl py-2 text-xs font-medium text-slate-500 active:bg-slate-100"
          >
            稍后再说
          </button>
        </div>
      </div>
    </div>
  );
}
