# WorkBuddy Manager Mobile App（独立版 · 脱离电脑）

基于开源项目 [`ithtelab/workbuddy-manager`](https://github.com/ithtelab/workbuddy-manager) 开发的 **React Native (Expo)** 跨平台手机版 App，已将完整协议与账号池核心引擎直接内置到手机端，**打开即用，完全脱离电脑与远程服务器**（同时仍保留可选的「示例数据」与「连接远程服务器」切换）。

## 手机端内置引擎（脱离电脑直接运行）

- **直连腾讯 CodeBuddy / WorkBuddy 协议引擎**（`src/engine/tencent.ts`）：
  - 手机端直接发起国内版 (`cn`) / 国际版 (`global`) 微信/QQ 扫码登录与轮询
  - 手机端直连执行单账号/批量每日签到、活动补偿领取、实时积分余额与套餐到期包查询
  - 手机端直连执行 Token 续期、连通性测活、实时模型目录拉取（`/v3/config` + 企业模型接口）
  - 手机端内置账号池选号与故障冷却路由，在「对话演练场」中直连腾讯 SSE 流式对话，并自动落库调用日志、用量图表与调用抓包轨迹
- **本机持久化数据库与 JSON 导入导出**（`src/engine/localStore.ts`）：
  - 所有账号凭证、日志、统计、抓包轨迹、密钥、红包、模型映射与规则均持久化保存在手机本地
  - 兼容原项目 `workbuddy-*.json` 格式，支持一键粘贴导入账号与一键复制导出备份

> 提示：打包为 **Android APK / iOS App** 或在手机 **Expo Go** 中运行时，原生网络层无浏览器跨域限制，可 100% 直连腾讯官方接口；若在电脑浏览器 (`localhost:8081`) 预览，浏览器同源策略会拦截对腾讯域名的直连请求，此时可在「工作台」切换「示例数据」预览完整交互，或在手机真机运行。

## 核心特性

- **多服务器管理 & 双认证模式**
  - 支持保存多个 WorkBuddy Manager 实例（HTTPS 域名、局域网 IP、反代子路径），支持连通性探测（`/api/healthz`）与一键切换
  - 支持 **管理员账号密码登录**（Cookie 会话，解锁全量敏感管理功能）与 **管理面 API Token 登录**（`Authorization: Bearer wbt_...`）
  - 内置 **离线演示模式（Demo Mode）**：无需连接真实服务器即可一键完整体验全部页面与交互
- **完整覆盖 Web 端全部模块**
  - **仪表盘（总览）**：实时 RPM / 在途并发走势、池健康度、风险预警确认、效期提醒、快捷运维（一键签到 / 刷新积分 / 重载上游）、近 7 天调用趋势
  - **账号池管理**：国内版 (`cn`) / 国际版 (`global`) 与多上游分组切换、搜索与状态分档、**微信/QQ 扫码纳管与重登**（原生生成二维码 + 实时轮询状态 + 一键复制/打开授权链接）、单账号签到/测活/Token 续期/刷积分/临时启停/强冷清冷/备注/权重/代理绑定/跳过定时任务
  - **密钥管理**：手工密钥 / 红包密钥分栏、创建与编辑（额度、日限、积分上限、IP 与模型白名单、分组绑定）、**一键查看并复制明文密钥**、重置用量、启停与删除
  - **监控中心**：
    - **用量统计**：今日按小时 / 近 7 天 / 近 30 天趋势图、积分收支统计、按模型 / 按密钥 / 按账号明细排行
    - **调用日志**：按状态码与关键词筛选、首帧/首字/总耗时、缓存命中率、扣费与完整详情抽屉
    - **调用轨迹（Trace Tap）**：抓包开关、会话列表、逐轮回放、**客户端视角 / 网关改写视角 / 与上一轮 Diff 对比**
  - **工作台扩展**：
    - **模型中心**：按系列筛选模型目录、上下文/输出上限、倍率、推理档位与能力标签
    - **对话演练场（Playground）**：移动端原生对话界面、模型与思考档位选择、系统提示词、思考链与积分扣费展示
    - **红包中心**：创建积分/Token 红包、查看领取进度、复制抽奖分享链接、收回整批密钥
    - **任务与签到记录**：自动任务流水、签到记录、成长任务执行（preview / claim / full）、每日任务与令牌续期计划
    - **安全与 IP 管控**：白/黑名单切换、CIDR 规则增删、访问拦截日志、管理员审计日志
    - **系统设置中心**：多上游与探测、上游核心配置、模型别名映射、出口代理线路池、管理面 API Token、管理用户与会话吊销、PostgreSQL 异地备份与 SQLite 在线压缩、Watchdog 页面改版监控、系统更新与更新日志

## 快速运行

### 1. 安装依赖

```bash
cd workbuddy-mobile
npm install --legacy-peer-deps
```

### 2. 手机真机扫码运行（Expo Go）

1. 在手机应用商店安装 **Expo Go**（Android / iOS）
2. 启动开发服务器：

```bash
npx expo start
```

3. 使用 Expo Go 扫描终端里的二维码即可在手机上实时运行。

### 3. 浏览器移动端预览

```bash
npx expo start --web
```

### 4. GitHub Actions 免费云端自动编译 APK（推荐，无需本机装 Android SDK）

工程已内置完整的 GitHub Actions 构建工作流 `.github/workflows/build-apk.yml`：

1. 在 GitHub 新建一个仓库（公开或私有均可），并将 `workbuddy-mobile` 目录推送上去：
   ```bash
   cd workbuddy-mobile
   git init
   git add .
   git commit -m "feat: WorkBuddy Mobile standalone app"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<你的仓库名>.git
   git push -u origin main
   ```
2. 推送后进入 GitHub 仓库的 **Actions → Build Android APK**（也可手动点击 **Run workflow** 选择 `release` 或 `debug`）：
   - 自动完成 Node 20 / JDK 17 / Android SDK 配置、TypeScript 检查、Expo 原生工程生成与 Gradle Release 签名编译；
   - 约 3~5 分钟后，在构建详情页底部的 **Artifacts** 下载 `WorkBuddyManager-APK` 解压即可得到可安装的 **`WorkBuddyManager.apk`**。
3. 如需自动发布到 GitHub Releases，只需打标签并推送：
   ```bash
   git tag v1.0.0 && git push origin v1.0.0
   ```

### 5. 使用 Expo EAS 云端编译 APK（可选）

已内置 `eas.json`（`preview` / `production` 均配置为生成直接可安装的 `.apk`）：

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

> 说明：由于自托管 WorkBuddy Manager 常运行在局域网 HTTP 端口（如 `http://192.168.x.x:7864`），`app.json` 已开启 Android `usesCleartextTraffic` 与 iOS ATS 允许明文 HTTP 访问，公网部署强烈建议通过 HTTPS 反向代理接入。
