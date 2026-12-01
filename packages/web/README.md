# Builder Recap 2026 · 前端

React + Vite 纯前端渲染 8 幕故事流，默认零上传本地预览与 Canvas 长图导出。

```bash
npm run dev:web               # 本地开发 http://127.0.0.1:5173（自动挂载 /collector/*）
npm run build:web             # 构建静态产物至 packages/web/dist（含 /collector/* 与 SPA 回落页）
VITE_BASE=/builder-recap-2026/ npm run build:web  # 子路径静态托管（如 GitHub Pages）
```

- 路由：`/` 生成引导 · `/2026` 本地预览与隐私台（支持 `?import=1#<base64url>`）。
- 本地草稿只存 `sessionStorage`，PNG 海报用 Canvas 在浏览器内绘制，零上传。
- 报告校验直接复用 `packages/collector/src/validate.mjs`，与采集器保持同一套数据契约。
