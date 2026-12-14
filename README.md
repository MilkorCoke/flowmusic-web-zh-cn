# Google Flow Music 原生中文汉化脚本

为 **Google Flow Music**（`flowmusic.app` / `flowmusic.google`）打造的打开即自动生效的原生中文汉化油猴脚本，适配 **iPad Edge (Stay 移动版)**、**Safari (Userscripts / Stay)** 及桌面端 **Tampermonkey / Violentmonkey**。

## 直装链接

- **油猴脚本直装（复制到 Stay / Tampermonkey 导入）**：
  https://raw.githubusercontent.com/MilkorCoke/flowmusic-web-zh-cn/main/dist/flowmusic-web-zh-cn.user.js

## 核心特性

- **打开即自动原生汉化**：页面无任何多余悬浮球或遮挡控件；如需切换 **简体中文 / 繁體中文 / 官方原版英文**，可在 Stay / Tampermonkey 插件菜单中一键热切。
- **全面覆盖 Flow Music 界面**：包含左侧导航、AI 制作人设置（`Instrument` / `Ghostwriter` / `Producer` / `Customize Producer`）、歌曲编辑（`Cover` / `Replace` / `Extend` / `Remix`）、四分轨控制（`Vocals` / `Drums` / `Bass` / `Other` / `Mute` / `Solo`）、工坊（`Spaces`）、音乐视频（`Music videos`）、隐私发布与点数配额等。
- **严格隔离歌词与对话正文**：自动跳过歌词正文、对话 Markdown 正文、代码块及输入框，仅翻译 UI 界面与操作按钮。

## 本地构建与测试

```bash
npm run build
npm test
```
