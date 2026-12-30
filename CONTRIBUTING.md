# 参与开发 · Contributing

欢迎用中文或英文提交 Issue 和 Pull Request。Issues and pull requests are welcome in Chinese or English.

本仓库独立维护，请将 Issue 和 PR 提交到 [SunShine00911/dsh-snowcraft](https://github.com/SunShine00911/dsh-snowcraft)，而不是原作者的仓库。This repository is independently maintained; please file issues and pull requests here, not with the original author. 来源与重建过程见 [docs/PROVENANCE.md](docs/PROVENANCE.md)。

## 报告问题 / Bug reports

请说明 DSH 版本、操作系统、显示缩放、操作位置（输入框上沿或窗底）、鼠标动作、预期和实际结果。拖放问题请注明松手前是否停顿。截图只需保留雪景区域，遮掉会话内容、用户名和本地路径。

Include the DSH version, OS, display scaling, location (composer or sill), exact gesture, expected result and actual result. For drag issues, mention whether you paused before releasing. Crop screenshots to the snow and redact chat content, usernames and local paths.

## 修改和验证 / Making changes

1. 在 [src](src) 修改源码，避免直接编辑 `client.js`。Edit the source, not the generated client.
2. 修改交互文案时，同步更新 [中文](locale/zh.json) 和 [English](locale/en.json)。Keep both locales in sync.
3. 修复物理问题时，在 [test/world.test.js](test/world.test.js) 加入可复现的手势或碰撞测试。Use deterministic pointer samples and simulated time for physics regressions.
4. 在仓库根目录执行以下命令。Run these commands at the repository root with Node.js 24:

```sh
npm run build
npm test
npm pack --dry-run --ignore-scripts
```

5. 同时提交源码与重新生成的 `client.js`，不要提交本地配置、压缩包或私有录像。Commit the rebuilt client alongside its source. Keep personal settings, archives and private recordings out of the repository.

## 手动检查 / Manual checks

- 输入框能正常输入，按住 `Alt` 能操作雪下的按钮。Typing still works, and holding `Alt` exposes covered controls.
- 轻推、快速甩出、堆三层和 `Esc` 取消拖动符合预期。Check soft contact, throws, three-layer stacking and drag cancellation.
- 检查明暗主题、窗口缩放和减少动态效果。Check both themes, resizing and reduced motion.
