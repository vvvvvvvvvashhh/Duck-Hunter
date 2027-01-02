# Duck Hunter

[English](../README.md)

**[在线游玩](https://n1n3vasthr33h.itch.io/duck-hunter)** · [下载离线版](https://github.com/vvvvvvvvvashhh/Duck-Hunter/releases/latest)

三发子弹，十二只鸭子，还有一只好狗。

[![Duck Hunter](meadow.jpg)](https://n1n3vasthr33h.itch.io/duck-hunter)

点击或轻触屏幕射击。按 **W** 唤犬，按 **P** 打开设置。

草场、动物、天气和声音都由代码生成。游戏自动匹配 16 种语言，可在支持 WebGL 2 的浏览器中离线运行。

### 构建 · Node.js

```sh
npm ci
npm run build
```

打开 `dist/index.html`。按 **P → HDR** 查看状态和校准白阶。兼容的独立窗口默认自动开启，内嵌页面使用 SDR。[显示设置与脚边留鸭](HDR.zh-CN.md) · 运行 `npm test` 检查玩法。

`npm run build:ab` 生成玩法相同的两版游戏，A 保留原光影，B 使用新光影。安装 Chromium 后运行 `npm run compare`，可生成同帧对比页 `dist/AB.html` 和离线压缩包。对比页也能直接进入双鸭、三鸭练习。运行 `npm run test:compare` 检查成品。

### [MIT + 强制署名](../LICENSE)

分发或公开运行本作及其衍生版本时，请保留许可声明，并清楚标注

`Duck Hunter by N1n3VASthR33H`

[Three.js · MIT](../THREE-LICENSE.txt)
