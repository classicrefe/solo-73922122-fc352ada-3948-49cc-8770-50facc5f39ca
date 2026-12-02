# 楼层导览牌套版系统（Floor Sign Studio）

展馆楼层导览牌的套版网页：**一份带文字与图形图层的母版，最多排 500 块牌**；
可打开任意一块牌预览、单独改字或移动图层；母版改动按「属性键」只传播给没单独改过的属性；
单牌可逐项恢复母版当前值；母版删层会清掉各牌在该层的改动，同名重加从母版值开始；
整套导出为可单独打开的 SVG（ZIP 打包），出图期间可照常编辑，文件内容以点击导出瞬间的快照为准。

技术栈：Vite 5 + TypeScript 5 + React 18 + JSZip；测试 Vitest + Playwright；部署 Docker Compose + nginx。

## 本地开发

```bash
npm install
npm run dev        # http://localhost:5173
```

## 构建与测试

```bash
npm run build      # tsc 类型检查 + vite 生产构建（dist/）
npm run test       # 核心模型 / 继承 / 删层重建 / 导出快照的单元测试
npm run preview    # 本地预览生产构建 http://localhost:4173

# 浏览器端到端实测（需先 npm run build，并安装 chromium）
npx playwright install chromium
npm run e2e
```

## Docker Compose 启动

```bash
docker compose up --build -d
# 打开 http://localhost:8080
docker compose logs -f
docker compose down
```

镜像为多阶段构建：`node:22-alpine` 内 `npm ci && npm run build`，产物由 `nginx:1.27-alpine` 托管。
不使用 Docker 时，也可以直接 `npm ci && npm run build && npm run preview -- --host 0.0.0.0`。

## 功能与语义说明

### 数据模型（`src/core/model.ts`）

- `DocState = { canvas, layers: MasterLayer[], signs: Sign[] }`；
- 每个母版图层有稳定 `id`（种子图层用固定 id，新增图层用 `uid()`）；
- 每块牌的改动是稀疏覆盖表 `sign.overrides[layerId][propKey] = value`：
  - 没有某个属性键 → 生效值取母版当前值，母版改动自动传播；
  - 有某个属性键 → 该属性保持单牌值，母版改动不覆盖它；
  - 「位置」项对应 `x/y` 两个键，「字体」项对应 `fontFamily/fontWeight/fontSize`。
- 逐项恢复 = 删除对应属性键（`restoreOverrideItem`），随后立即合并到母版当前值；
  另有「恢复此层全部」「恢复整牌全部」。
- `deleteMasterLayer` 删除母版图层时，同步删除所有牌 `overrides[layerId]`；
  重新添加同名图层会生成**新 id**，旧覆盖不可能复活，天然从母版默认值开始。

### 导出（`src/core/exporter.ts` + `src/core/svg.ts`）

- 点击导出时同步 `structuredClone(doc)` 得到快照；渲染管线只遍历快照，
  每 20 块 `setTimeout(0)` 让出主线程并回报进度，因此出图期间界面可继续编辑；
- 每个牌渲染为带 `<?xml?>`、`xmlns`、`width/height/viewBox` 的独立 SVG
  （中文、多行文本、矩形圆角、椭圆、路径、描边、透明度均支持，XML 转义）；
- JSZip 以 STORE 方式打包到 `floor-signs/sign-001-牌名.svg …`（中文文件名保留 UTF-8 标志），
  浏览器触发下载 `楼层导览牌整套SVG-时间戳.zip`；
- 右侧牌册面板另有「下载此牌 SVG」，取点击时刻的实时状态。

### 界面

- 左栏：母版图层管理（添加文字/矩形/椭圆/路径、显隐、上下移层、两步确认删除）+
  上下文属性表单（母版模式直接改母版；单牌模式写覆盖，每个被改项带 ↺ 恢复按钮）；
- 中栏：800×1200 画布按容器自适应缩放，点选图层、指针拖动移动（写 x/y 覆盖或母版坐标）、
  方向键微调（Shift=10px）；单牌模式下被改过的图层有琥珀虚线框与「改」角标；
- 右栏：牌数步进（1–500，可一键排满 500）、搜索、牌列表（显示改动项数徽标）、
  当前牌的改动清单（按图层分组、逐项恢复 / 全部恢复 / 下载单牌 SVG）；
- 页头导出按钮带进度条与状态提示。

### 画布拖动语义（`src/core/dragController.ts` + `Stage.tsx`）

- 一次拖动只归属**起拖的那个指针**（鼠标按键 / 手指的 pointerId）：进行中第二根手指或
  其他按键的按下、移动、抬起一律忽略，不能挪动任何图层，也不能抢走当前拖动；
- 起拖时固化编辑目标（母版或具体某块牌）与图层 id：拖动中切牌、切换母版/单牌都不会
  把位移写到新目标上，补丁只回落到起拖时的牌/母版；
- 切牌、切换母版、正在拖的图层被删除、系统取消手势（`pointercancel`）或丢失指针捕获
  （`lostpointercapture`）时结束拖动；已显示并提交的位置保留，结束后不再产生改动；
  被删图层的覆盖由模型层一并清除，不会复活单牌改动；
- 触摸依赖 `touch-action: none` 防止浏览器手势抢占，鼠标仅响应主键。

## 实测与验收

见 [`验收报告.md`](./验收报告.md)（含删层重建、出图途中改版的实测步骤与结果、余项）。
