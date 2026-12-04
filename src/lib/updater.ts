import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

export interface ReleaseUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  htmlUrl: string;
  directApkUrl: string | null;
  mirrorApkUrl: string | null;
  apkUrls: string[];
  apkFileName: string;
  apkSizeBytes: number | null;
}

export interface ApkDownloadProgress {
  progress: number; // 0..100, or -1 if unknown
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec?: number;
  message: string;
}

export interface ApkInstallResult {
  status: 'installing' | 'needs_permission';
  fileName: string;
}

interface ApkUpdaterPluginInterface {
  downloadAndInstall(options: { urls: string[]; fileName: string }): Promise<ApkInstallResult>;
  installDownloaded(options: { fileName: string }): Promise<ApkInstallResult>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const ApkUpdater = registerPlugin<ApkUpdaterPluginInterface>('ApkUpdater');

export function getRuntimePlatform(): 'android-apk' | 'ios-native' | 'pwa-web' {
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'android' ? 'android-apk' : 'ios-native';
  }
  return 'pwa-web';
}

export function supportsInAppApkUpdate(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getAppVersion(): string {
  return typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
}

export function getDefaultGithubRepo(): string {
  return typeof __GITHUB_REPO__ !== 'undefined' ? __GITHUB_REPO__ : 'tjcisyourdady-gif/homestay-inventory';
}

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubReleaseResponse {
  tag_name: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url: string;
  assets?: GitHubAsset[];
}

export async function checkGitHubReleaseUpdate(
  repo: string,
  useChinaMirror = true
): Promise<ReleaseUpdateInfo> {
  const cleanRepo = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '');
  const currentVersion = getAppVersion();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(`https://api.github.com/repos/${cleanRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });

    if (res.status === 404) {
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseName: `v${currentVersion}`,
        releaseNotes: '仓库暂未发布正式 Release 版本',
        publishedAt: '',
        htmlUrl: `https://github.com/${cleanRepo}/releases`,
        directApkUrl: null,
        mirrorApkUrl: null,
        apkUrls: [],
        apkFileName: `homestay-inventory-v${currentVersion}.apk`,
        apkSizeBytes: null,
      };
    }

    if (!res.ok) {
      throw new Error(`GitHub 接口返回 ${res.status}`);
    }

    const data = (await res.json()) as GitHubReleaseResponse;
    const latestVersion = (data.tag_name || currentVersion).replace(/^v/i, '');
    const apkAsset = (data.assets ?? []).find((a) => a.name.toLowerCase().endsWith('.apk'));
    const directApkUrl = apkAsset?.browser_download_url ?? null;
    const mirrorApkUrl = directApkUrl && useChinaMirror ? `https://ghfast.top/${directApkUrl}` : directApkUrl;

    const apkUrls: string[] = [];
    if (directApkUrl) {
      if (useChinaMirror) {
        apkUrls.push(`https://ghfast.top/${directApkUrl}`);
        apkUrls.push(`https://hk.gh-proxy.org/${directApkUrl}`);
        apkUrls.push(`https://gh-proxy.org/${directApkUrl}`);
        apkUrls.push(`https://gh-proxy.com/${directApkUrl}`);
      }
      apkUrls.push(directApkUrl);
    }

    return {
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      currentVersion,
      latestVersion,
      releaseName: data.name || data.tag_name || `v${latestVersion}`,
      releaseNotes: data.body?.trim() || '包含性能优化与功能改进。',
      publishedAt: data.published_at || '',
      htmlUrl: data.html_url,
      directApkUrl,
      mirrorApkUrl,
      apkUrls,
      apkFileName: apkAsset?.name || `homestay-inventory-v${latestVersion}.apk`,
      apkSizeBytes: apkAsset?.size ?? null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function downloadAndInstallApkInApp(
  urls: string[],
  fileName: string,
  onProgress: (p: ApkDownloadProgress) => void
): Promise<ApkInstallResult> {
  const listener = await ApkUpdater.addListener('downloadProgress', onProgress);
  try {
    return await ApkUpdater.downloadAndInstall({ urls, fileName });
  } finally {
    await listener.remove();
  }
}

export async function installCachedApkInApp(fileName: string): Promise<ApkInstallResult> {
  return ApkUpdater.installDownloaded({ fileName });
}

export async function openExternalDownload(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function formatSpeed(bytesPerSec: number | undefined): string {
  if (!bytesPerSec || bytesPerSec <= 0) return '';
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${Math.round(bytesPerSec / 1024)} KB/s`;
}
