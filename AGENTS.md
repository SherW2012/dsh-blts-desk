# BLTS 插件开发约定

- 本仓库保存 DeepSeek Harness 插件和本机工作台源码。
- 素材调研、整理和文案由 Antigravity 完成；Codex 负责代码、派稿和取回；最终发布由用户安排。
- 一个任务只处理一个平台。沿用已绑定的两个 Antigravity 会话，避免重复派发。
- 用户自己的工作流与写作规范保存在 `BLTS_VAULT` 指定的 Obsidian 目录。
- `data/`、`vault/`、`writing-routes.json` 是本机内容，不提交到 Git。
- JavaScript 语法检查运行 `npm run check`；本机 API 集成检查运行 `npm test`。
- 测试应使用独立端口和临时数据目录，不连接真实会话或执行发布。
