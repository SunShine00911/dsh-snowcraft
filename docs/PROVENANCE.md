# 来源与重建说明 · Provenance

## 上游与许可

- 原始插件：**Snowcraft**，仓库 [`TheLittilecat/dsh-claude-snow`](https://github.com/TheLittilecat/dsh-claude-snow)，作者 TheLittilecat。
- 上游许可证：[MIT](../LICENSE)，版权声明为 `Copyright (c) 2026 Snowcraft contributors`，本仓库原样保留。
- 还原所依据的上游基线：`main` 的 `d2cc2ca`（`Add files via upload`）。该提交只有根目录下的构建与说明文件，没有 `src/`、`locale/` 或 `test/`。
- 本仓库：[`SunShine00911/dsh-snowcraft`](https://github.com/SunShine00911/dsh-snowcraft)。

本仓库不是 GitHub fork，也没有指向原作者仓库的 remote。它与原作者后续的仓库没有隶属关系，也不代表原作者认可其中的改动。

## 重建了什么

上游的 `client.js` 是 `build.mjs` 拼接 `src/world.js`、`src/paint.js`、`src/mount.js` 与两份 locale 后的单文件产物。最初的源码还原从 `client.js` 反解出这些文件，并在未改动功能的上游基线上验证：`npm run build` 生成的 `client.js` 与上游逐字节相同，`npm test` 与 `npm pack --dry-run --ignore-scripts` 通过。

在这个可重建基线上，本仓库继续加入了 DSH 0.4 兼容范围、雪人成形摆手、过载压塌、雪球压坑与雪床高度标定，这些改动的源码、双语说明和确定性测试都在树内；版本历史见 [CHANGELOG.md](../CHANGELOG.md)。

还原的 `src/` 不是原作者遗失的原始文件，而是从生成物反解得到的等价源码；若原作者之后发布原始源码，两者实现细节可能不同。

## 独立维护的起点

2026-12-30，在确认原 Issue 长期没有回应后，本项目从还原版与特性分支重建为独立的 Git 历史：新的初始提交包含 1.3.0 的全部源码、测试、文案与重建后的 `client.js`，不带旧 fork 的提交、分支或远端。此前的 fork 与分支仅作为历史存档保留在 GitHub 的 `SunShine00911/dsh-claude-snow` 下，不再接收更新。

独立后的工作约定沿用上游的贡献规范：改 `src/`、同步 `locale/`、在 `test/world.test.js` 补确定性测试、运行 `npm run build`、`npm test`、`npm pack --dry-run --ignore-scripts`，并同时提交源码与重建的 `client.js`。

## 已定行为（不要回退）

以下是独立维护前已由体验反馈确定的规则，修改物理或绘制时请保持：

| 项目 | 约定 |
| --- | --- |
| 风吹雪 | 已移除。不要恢复 `wisps`、`windSpray`、`spindrift`、细雨花或表面雪丝：它们会穿模，且不区分迎风坡与背风坡。 |
| 压坑阴影 | 不要加回椭圆阴影或径向渐变；保留真实高度下陷与软边。 |
| 摆手 | 两层成形摆三下；补上第三层重新摆三下；每次约 2.4 秒；减动态效果时静止；到时停止。 |
| 过载 | 第四颗球压塌完整三层；明显更大的球压垮两层；高速撞头只打掉顶层。 |
| 雪床 | 成熟平均约 35–45 px，自然恢复约 1.12 px/s，上限 84 px；不要退回约 18 px 饱和、约 57 px 上限的旧标定。 |

## 重新验证重建

```sh
npm run build
git diff --exit-code -- client.js
npm test
npm pack --dry-run --ignore-scripts
```

`npm run build` 由 `src/` 与 `locale/` 重新生成 `client.js`；`git diff --exit-code` 为空说明树内产物与源码一致。CI 在推送到 `main` 与 PR 时执行同样的检查。
