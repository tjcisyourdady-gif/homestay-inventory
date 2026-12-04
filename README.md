# 民宿物资盘点助手（Homestay Inventory）

面向民宿日常运营的**跨端物资盘点工具**，一套代码同时提供：
- **iOS / 安卓通用 PWA 网页应用**：托管在 GitHub Pages，Safari / Chrome “添加到主屏幕”即像原生 App 使用，推送代码自动部署，打开自动提示刷新更新。
- **Android 原生 APK 安装包**：通过 Capacitor 打包，GitHub Actions 自动构建并发布到 GitHub Releases；App 启动时自动检查最新 Release 并支持国内加速通道（`gh-proxy`）一键下载安装更新。
- **多手机云端实时同步（Supabase）**：离线可用、联网自动同步，老板 / 管家 / 保洁阿姨多手机实时共享数据，支持生成「门店同步口令」发微信一键接入。

## 核心功能

1. **物资总台账 + 多状态追踪**：
   - 预设民宿布草（浴巾、面巾、地巾、四件套）、易耗品（牙具、拖鞋、矿泉水）、客房设备（吹风机）模板。
   - 每项物资自动拆分：**干净库存**、**客房在用（由各房间自动汇总）**、**待洗**、**送洗中**、**报损累计**，并实时计算在册总数与低库存预警。
2. **房间号精细管理（房间数与总数实时联动）**：
   - 按楼层、房态（在住 / 空净 / 待打扫 / 维修中）管理每间房的标配数与实有数。
   - **一键退房收脏**：自动将房内布草转入总台账「待洗」、清零易耗品并将房间标记为「待打扫」。
   - **一键按标配补齐**：自动从「干净库存」领用差额补齐房间标配并标记为「空净」。
3. **极速实盘与平账**：
   - 大按钮 `+ / -` 单手盘点，自动计算盘盈/盘亏，一键平账并保留历史盘点单。
4. **报表导出与备份**：
   - 支持一键导出 Excel 可直接打开的 CSV（物资总表、房间明细、操作流水）及 JSON 全量备份/恢复。

---

## 快速启用多手机云端同步（免费 Supabase，约 3 分钟）

1. 打开 [Supabase](https://supabase.com) 注册并创建一个免费项目。
2. 进入左侧 **SQL Editor**，粘贴本仓库 [supabase/schema.sql](./supabase/schema.sql) 的内容并点击 **Run**（也可在 App 内「设置 → 复制建表 SQL」直接复制）。
3. 进入 **Project Settings → API**，复制 **Project URL** 和 **anon public key**。
4. 在 App 内「设置 → 多手机云端实时同步」填入并保存测试连接。
5. 点击 **「生成并复制口令」** 发到民宿微信群，保洁/管家在自己手机上粘贴导入即可秒连同一套云端数据！

> 进阶：如果你希望每次编译出来的 PWA 和 APK **自带默认云端配置**，可以在 GitHub 仓库的 `Settings → Secrets and variables → Actions` 中添加：
> - `VITE_SUPABASE_URL`
> - `VITE_SUPABASE_ANON_KEY`
> - `VITE_DEFAULT_WORKSPACE`（可选，默认 `default`）

---

## 发布新版本与自动更新说明

### 1. 更新网页版 / iOS PWA
直接推送代码到 `main` 分支，GitHub Actions（`Deploy PWA to GitHub Pages`）会自动重新构建并部署；手机打开后顶部会提示「新版本已准备就绪，立即更新」。

### 2. 发布新版 Android APK
1. 修改 `package.json` 中的 `version`（例如改为 `1.0.1`）。
2. 提交并打 Tag 推送：
   ```bash
   git add .
   git commit -m "release: v1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```
3. GitHub Actions（`Build & Release Android APK`）会自动编译签名 APK 并发布到 GitHub Releases。
4. 已安装的旧版 Android App 启动后会自动检测到新版本并弹窗引导一键下载更新。

### 3. 固定 Android 签名密钥（强烈推荐，保证后续覆盖安装不冲突）
为了让每次发布的 APK 能直接覆盖升级而无需卸载重装，建议配置一次固定密钥并存到 GitHub Actions Secrets：
- `ANDROID_KEYSTORE_BASE64`：keystore 文件的 Base64 字符串
- `ANDROID_KEYSTORE_PASSWORD`：keystore 密码
- `ANDROID_KEY_ALIAS`：密钥别名
- `ANDROID_KEY_PASSWORD`：密钥密码

---

## 本地开发命令

```bash
npm install
npm run dev          # 本地开发预览
npm run build        # 构建 PWA 生产包
npm run build:apk    # 构建 Android APK 专用前端资源
npm run cap:sync     # 同步前端资源到 android/ 原生工程
```
