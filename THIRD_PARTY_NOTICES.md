# 第三方组件声明

本项目自身代码以 [MIT](LICENSE) 协议发布。下列第三方资源遵循各自的许可证。

## Material Symbols Light（图标）

- **版权**：Copyright 2022 Google LLC
- **来源**：[google/material-design-icons](https://github.com/google/material-design-icons)，经由 [Iconify](https://iconify.design/) 分发的 `material-symbols-light` 图标集
- **许可证**：Apache License 2.0（全文见 [icons/LICENSE](icons/LICENSE)）
- **本项目中的使用范围**：`icons/svg/` 下的 17 个 SVG 图标，以及生成后内联在 `lib/icons.js` 中的同一批图标
- **修改说明**：按 Apache-2.0 第 4(b) 条声明，我们对原文件做了以下改动：
  1. 移除固定的 `width="1em" height="1em"` 属性，改由 CSS 控制尺寸
  2. 移除多余的 `xmlns` 属性并压缩空白
  3. 以字符串形式内联进 `lib/icons.js`，颜色通过 `fill="currentColor"` 跟随主题

图标本身未被重新绘制或改动形状。

## 其他

- 项目不包含任何第三方 JavaScript 库，无 npm 依赖，无 CDN 外链
- Gitee、GitHub、Chrome 等名称与商标归各自所有者，本项目与它们没有隶属或背书关系
