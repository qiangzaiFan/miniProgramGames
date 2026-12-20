# 嫦娥冲上月

Cocos Creator **3.8.8** 微信小游戏工程，采用 Q 萌国风绘本风格。点击屏幕或按空格让嫦娥上升，停止点击后下落。包含章节闯关与无尽飞行。

## 当前完成范围

- 第1章「月宫云阶」8关精修：固定路线、不同障碍组合、月华收集、可见终点、三星目标。
- 公共界面：插画首页、六章地图、八关路线、出发说明、暂停、结算、广告复活弹窗及主题启动页。
- 六款透明障碍和六枚章节插画；第1章碰撞依据障碍透明轮廓，云门空洞可穿过。
- 后续五章各8关，具有独立名称、路线与机制配置：风场、冰霜预警、星桥虚实、玉兔引路、月门组合。后续章节场景仍复用公共美术，尚未逐章精修插画。
- 每局一次激励视频复活，从最近的安全检查点继续，带倒计时与保护时间。取消或未看完广告不会发放复活。

## 打开与构建

用 Cocos Dashboard 导入本目录，选择 Creator 3.8.8，打开 `assets/scenes/MoonPalace.scene`。

```powershell
CocosCreator.exe --project <工程绝对路径> --build "configPath=./build-config/wechatgame.json"
CocosCreator.exe --project <工程绝对路径> --build "configPath=./build-config/web-mobile.json"
```

在微信开发者工具导入 `build/wechatgame`，类型为「小游戏」。已配置 AppID `wx8a688a48f607672d`。网页构建位于 `build/web-mobile`，可在该目录运行 `python -m http.server 8000` 预览。

`assets/storybook.meta` 通过 `bundleConfigID` 关联 `settings/v2/packages/builder.json` 的 Creator 3.8.8 配置。微信构建会将插画放入 `subpackages/storybook`；网页构建保留本地资源包。主包约3.54 MiB，插画分包约1.51 MiB。不要只修改生成后的构建目录。

微信启动页模板在 `build-templates/wechatgame/`，重新构建后仍会保留。公共界面主要由 `MoonStage.ts` 在运行时创建；场景中的 `MoonFlight` 组件配置角色、音频和广告位。

启动过程统一使用月宫画卷，移除了星空加载界面。进度条显示数字百分比；引擎加载后延续当前进度，按分包下载与14项插画资源的完成情况推进，全部就绪后显示100%并进入首页。`assets/art/startup-moon.jpg` 与微信启动图保持一致，避免加载中切换画面。

旧星空底图 `moon-sky.jpg`、旧启动海报 `splash-moon.png` 已删除；场景初始背景也改用月宫画卷，构建检查会确认旧素材没有进入微信包。微信上传版本为1.0.2，手机验证请使用新生成的预览码。

**广告接入仍需填写真实激励视频广告位 ID**：选中场景 Canvas，在 `MoonFlight.rewardedVideoAdUnitId` 填写 `adunit-…`。当前为空时会提示广告暂不可用，不会模拟广告奖励。

## 代码与素材

| 内容 | 路径 |
| --- | --- |
| 飞行、碰撞、检查点和机制 | `assets/scripts/Flight.ts` |
| 公共 UI、地图与障碍显示 | `assets/scripts/MoonStage.ts` |
| 输入、页面流程、音频与资源加载 | `assets/scripts/MoonFlight.ts` |
| 六章48关配置 | `assets/scripts/LevelCatalog.ts` |
| 进度与广告 | `assets/scripts/ProgressStore.ts`、`assets/scripts/RewardedAdService.ts` |
| 游戏实际使用的绘本插画 | `assets/storybook/` |
| 生图原件与最终提示词 | `output/imagegen/`、`output/imagegen/prompts.jsonl` |
| 切图、元数据和碰撞轮廓生成 | `tools/prepare_storybook_art.py` |

插画使用 imagegen 的 CLI/API 模式、`gpt-image-2`，生图服务为用户指定的第二接口 `https://api.apexapi.roixw.com/v1`。透明贴图采用纯色底生成后去底，原件和处理结果均保存在工程中。运行游戏不需要生图 API 或密钥。

## 检查

Node.js 24：

```powershell
npm test
```

12项测试覆盖全部48关的自然通关与收集目标、碰撞轮廓、星桥与冰霜预警、边界、暂停、检查点复活、存档兼容和广告取消/完成。

构建后可运行浏览器检查（需要 Python、Pillow、Playwright 和 Chrome，Chrome 路径见脚本）：

```powershell
python tools/check_storybook_preview.py
python tools/check_wechat_build.py
```

前者用真实点击检查首页至开局、暂停和复活弹窗，并模拟第1章8关完成，覆盖手机和平板尺寸；后者检查微信分包、AppID、启动页模板持久化，并用 WebGL 渲染手机和平板启动页。截图和报告在 `output/verification/`。

本次 TypeScript 检查、12项测试及两个浏览器检查均通过。微信平台已成功生成预览二维码并返回分包大小；模拟器截图接口出现超时，尚未完成微信画布与手机真机验收。生成预览码不等于正式发布。

## 素材许可

部分原有角色、云层和音频来自课程资料所链接的[教程素材](https://github.com/leechenxiang/bajie-wont-fly/tree/99cf856a843d8da22ecfc8670c5135bc7eaa7be7/assets/game/art)。中文使用 Noto Sans SC 字体子集，许可证见 `licenses/NotoSansSC-OFL.txt`。
