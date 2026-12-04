package com.tjc.homestay.inventory;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
    private static final int PARALLEL_CHUNKS = 4;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean isDownloading = false;

    private static class ProbeResult {
        final String resolvedUrl;
        final long totalLength;
        final boolean supportsRange;

        ProbeResult(String resolvedUrl, long totalLength, boolean supportsRange) {
            this.resolvedUrl = resolvedUrl;
            this.totalLength = totalLength;
            this.supportsRange = supportsRange;
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        if (isDownloading) {
            call.reject("正在下载更新中，请稍候");
            return;
        }

        JSArray urlsArray = call.getArray("urls");
        String singleUrl = call.getString("url");
        String rawFileName = call.getString("fileName", "homestay-update.apk");
        String fileName = rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!fileName.endsWith(".apk")) {
            fileName += ".apk";
        }

        List<String> urls = new ArrayList<>();
        if (urlsArray != null) {
            for (int i = 0; i < urlsArray.length(); i++) {
                try {
                    String u = urlsArray.getString(i);
                    if (u != null && !u.trim().isEmpty()) {
                        urls.add(u.trim());
                    }
                } catch (Exception ignored) {
                }
            }
        }
        if (urls.isEmpty() && singleUrl != null && !singleUrl.trim().isEmpty()) {
            urls.add(singleUrl.trim());
        }

        if (urls.isEmpty()) {
            call.reject("缺少有效的 APK 下载地址");
            return;
        }

        final String targetName = fileName;
        isDownloading = true;

        executor.execute(() -> {
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    call.reject("无法创建本地缓存目录");
                    return;
                }

                // Clean older cached APKs
                File[] existing = updatesDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    }
                }

                File outFile = new File(updatesDir, targetName);
                Exception lastError = null;
                boolean success = false;

                // 1. Race mirrors in parallel to pick the fastest reachable node
                emitProgress(0, 0, -1, 0, "正在自动优选最快国内节点...");
                ProbeResult best = raceFastestMirror(urls);

                if (best != null && best.supportsRange && best.totalLength > 200000) {
                    try {
                        emitProgress(1, 0, best.totalLength, 0, "多线程高速下载中...");
                        downloadParallel(best.resolvedUrl, outFile, best.totalLength);
                        if (isValidApkZip(outFile) && outFile.length() == best.totalLength) {
                            success = true;
                        } else {
                            //noinspection ResultOfMethodCallIgnored
                            outFile.delete();
                            lastError = new Exception("多线程下载校验未通过，切换普通通道重试");
                        }
                    } catch (Exception ex) {
                        //noinspection ResultOfMethodCallIgnored
                        outFile.delete();
                        lastError = ex;
                    }
                }

                // 2. Fallback sequential single-stream download across candidate URLs
                if (!success) {
                    for (int i = 0; i < urls.size(); i++) {
                        String candidateUrl = urls.get(i);
                        emitProgress(0, 0, -1, 0, "正在下载安装包（线路 " + (i + 1) + "/" + urls.size() + "）...");
                        try {
                            downloadFileSingleStream(candidateUrl, outFile);
                            if (isValidApkZip(outFile)) {
                                success = true;
                                break;
                            } else {
                                //noinspection ResultOfMethodCallIgnored
                                outFile.delete();
                                lastError = new Exception("下载文件校验失败（非有效 APK 包）");
                            }
                        } catch (Exception ex) {
                            //noinspection ResultOfMethodCallIgnored
                            outFile.delete();
                            lastError = ex;
                        }
                    }
                }

                if (!success) {
                    String msg = lastError != null && lastError.getMessage() != null
                            ? lastError.getMessage()
                            : "下载失败，请检查网络连接";
                    call.reject("APK 下载失败：" + msg);
                    return;
                }

                emitProgress(100, outFile.length(), outFile.length(), 0, "下载完成，正在拉起系统安装...");

                JSObject result = launchInstaller(outFile, targetName);
                call.resolve(result);
            } finally {
                isDownloading = false;
            }
        });
    }

    @PluginMethod
    public void installDownloaded(PluginCall call) {
        String rawFileName = call.getString("fileName", "homestay-update.apk");
        String fileName = rawFileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        File apkFile = new File(new File(getContext().getCacheDir(), "updates"), fileName);
        if (!apkFile.exists() || !isValidApkZip(apkFile)) {
            call.reject("安装包不存在或已失效，请重新下载");
            return;
        }
        JSObject result = launchInstaller(apkFile, fileName);
        call.resolve(result);
    }

    private ProbeResult raceFastestMirror(List<String> urls) {
        ExecutorService pool = Executors.newFixedThreadPool(Math.min(urls.size(), 5));
        ExecutorCompletionService<ProbeResult> ecs = new ExecutorCompletionService<>(pool);
        List<Future<ProbeResult>> futures = new ArrayList<>();

        for (String url : urls) {
            futures.add(ecs.submit(() -> probeMirror(url)));
        }

        ProbeResult winner = null;
        long deadline = System.currentTimeMillis() + 6500L;
        for (int i = 0; i < urls.size(); i++) {
            long remain = deadline - System.currentTimeMillis();
            if (remain <= 0) break;
            try {
                Future<ProbeResult> f = ecs.poll(remain, TimeUnit.MILLISECONDS);
                if (f == null) break;
                ProbeResult res = f.get();
                if (res != null && res.supportsRange && res.totalLength > 200000) {
                    winner = res;
                    break;
                }
            } catch (Exception ignored) {
            }
        }

        for (Future<ProbeResult> f : futures) {
            f.cancel(true);
        }
        pool.shutdownNow();
        return winner;
    }

    private ProbeResult probeMirror(String urlStr) {
        HttpURLConnection conn = null;
        try {
            conn = openWithRedirects(urlStr, "bytes=0-1023", 4500, 4500);
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_PARTIAL) {
                String cr = conn.getHeaderField("Content-Range");
                long total = parseTotalFromContentRange(cr);
                // Confirm PK zip header in first 2 bytes
                try (InputStream in = conn.getInputStream()) {
                    int b0 = in.read();
                    int b1 = in.read();
                    if (b0 == 0x50 && b1 == 0x4B && total > 200000) {
                        return new ProbeResult(conn.getURL().toString(), total, true);
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private long parseTotalFromContentRange(String contentRange) {
        if (contentRange == null) return -1;
        int slash = contentRange.lastIndexOf('/');
        if (slash < 0 || slash + 1 >= contentRange.length()) return -1;
        try {
            return Long.parseLong(contentRange.substring(slash + 1).trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private void downloadParallel(String resolvedUrl, File outFile, long totalLength) throws Exception {
        try (RandomAccessFile raf = new RandomAccessFile(outFile, "rw")) {
            raf.setLength(totalLength);
        }

        AtomicLong downloaded = new AtomicLong(0);
        long startTime = System.currentTimeMillis();
        AtomicLong lastEmitTime = new AtomicLong(startTime);

        ExecutorService pool = Executors.newFixedThreadPool(PARALLEL_CHUNKS);
        List<Future<Void>> futures = new ArrayList<>();
        long chunkSize = (totalLength + PARALLEL_CHUNKS - 1) / PARALLEL_CHUNKS;

        for (int i = 0; i < PARALLEL_CHUNKS; i++) {
            final long rangeStart = i * chunkSize;
            final long rangeEnd = Math.min(totalLength - 1, rangeStart + chunkSize - 1);
            if (rangeStart > rangeEnd) break;

            Callable<Void> task = () -> {
                HttpURLConnection conn = openWithRedirects(
                        resolvedUrl,
                        "bytes=" + rangeStart + "-" + rangeEnd,
                        10000,
                        20000
                );
                try {
                    int code = conn.getResponseCode();
                    if (code != HttpURLConnection.HTTP_PARTIAL && code != HttpURLConnection.HTTP_OK) {
                        throw new Exception("分片下载返回状态码 " + code);
                    }
                    try (InputStream in = new BufferedInputStream(conn.getInputStream(), 32768);
                         RandomAccessFile raf = new RandomAccessFile(outFile, "rw")) {
                        raf.seek(rangeStart);
                        byte[] buf = new byte[32768];
                        long remaining = (rangeEnd - rangeStart) + 1;
                        int read;
                        while (remaining > 0 && (read = in.read(buf, 0, (int) Math.min(buf.length, remaining))) != -1) {
                            raf.write(buf, 0, read);
                            remaining -= read;
                            long totalDone = downloaded.addAndGet(read);

                            long now = System.currentTimeMillis();
                            long prev = lastEmitTime.get();
                            if (now - prev >= 160 && lastEmitTime.compareAndSet(prev, now)) {
                                int percent = (int) Math.min(99, (totalDone * 100L) / totalLength);
                                long elapsedMs = Math.max(1, now - startTime);
                                long speedBps = (totalDone * 1000L) / elapsedMs;
                                emitProgress(percent, totalDone, totalLength, speedBps, "多线程高速下载中...");
                            }
                        }
                        if (remaining != 0) {
                            throw new Exception("分片数据不完整");
                        }
                    }
                } finally {
                    conn.disconnect();
                }
                return null;
            };
            futures.add(pool.submit(task));
        }

        try {
            for (Future<Void> f : futures) {
                f.get();
            }
        } catch (Exception ex) {
            for (Future<Void> f : futures) {
                f.cancel(true);
            }
            throw ex;
        } finally {
            pool.shutdownNow();
        }
    }

    private void downloadFileSingleStream(String urlStr, File outFile) throws Exception {
        HttpURLConnection conn = openWithRedirects(urlStr, null, 12000, 20000);
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new Exception("服务器返回状态码 " + code);
            }
            long totalBytes = conn.getContentLengthLong();
            long downloaded = 0;
            long startTime = System.currentTimeMillis();
            long lastEmitTime = startTime;

            try (InputStream in = new BufferedInputStream(conn.getInputStream(), 32768);
                 FileOutputStream out = new FileOutputStream(outFile)) {
                byte[] buffer = new byte[32768];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    downloaded += read;

                    long now = System.currentTimeMillis();
                    if (now - lastEmitTime >= 160) {
                        lastEmitTime = now;
                        int percent = totalBytes > 0
                                ? (int) Math.min(99, (downloaded * 100L) / totalBytes)
                                : -1;
                        long elapsedMs = Math.max(1, now - startTime);
                        long speedBps = (downloaded * 1000L) / elapsedMs;
                        emitProgress(percent, downloaded, totalBytes, speedBps, "正在下载安装包...");
                    }
                }
                out.flush();
            }
        } finally {
            conn.disconnect();
        }
    }

    private HttpURLConnection openWithRedirects(String urlStr, String rangeHeader, int connectMs, int readMs) throws Exception {
        String currentUrl = urlStr;
        for (int redirect = 0; redirect < 8; redirect++) {
            URL url = new URL(currentUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(connectMs);
            conn.setReadTimeout(readMs);
            conn.setRequestProperty("User-Agent", "HomestayInventory-Android-Updater");
            if (rangeHeader != null) {
                conn.setRequestProperty("Range", rangeHeader);
            }
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new Exception("重定向地址为空");
                }
                currentUrl = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new Exception("重定向次数过多");
    }

    private JSObject launchInstaller(File apkFile, String fileName) {
        JSObject ret = new JSObject();
        ret.put("fileName", fileName);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
            );
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(permIntent);
            ret.put("status", "needs_permission");
            return ret;
        }

        Uri apkUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                apkFile
        );
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        getContext().startActivity(installIntent);

        ret.put("status", "installing");
        return ret;
    }

    private boolean isValidApkZip(File file) {
        if (!file.exists() || file.length() < 100000) {
            return false;
        }
        try (FileInputStream fis = new FileInputStream(file)) {
            int b0 = fis.read();
            int b1 = fis.read();
            return b0 == 0x50 && b1 == 0x4B; // 'P' 'K' zip header
        } catch (Exception e) {
            return false;
        }
    }

    private void emitProgress(int progress, long downloadedBytes, long totalBytes, long speedBytesPerSec, String message) {
        JSObject payload = new JSObject();
        payload.put("progress", progress);
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        payload.put("speedBytesPerSec", speedBytesPerSec);
        payload.put("message", message);
        notifyListeners("downloadProgress", payload);
    }
}
