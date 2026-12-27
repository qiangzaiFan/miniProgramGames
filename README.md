# changeFly

《嫦娥冲上月》的 Cocos Creator **3.8.8** 微信小游戏工程，采用 Q 萌国风绘本风格。点击屏幕或按空格让嫦娥上升，停止点击后下落。包含章节闯关与无尽飞行。

## 当前完成范围

- 第1章「月宫云阶」8关技巧挑战：每关独立高低路线，8～20组障碍、18～38秒飞行，逐步引入风场、连续升降、移动玉门、月潮和三段章末试炼。第3关起需要主动变换高度。
- 第1章一星为抵达终点，二星要求全收集，三星要求全收集且不复活；通关即可继续下一关。失败弹窗可直接免费重试，并显示本次/历史最远进度、剩余云门与失败原因。旧存档星级及解锁保留。
- 公共界面：插画首页、六章地图、八关路线、出发说明、暂停、结算、广告复活弹窗及主题启动页。
- 48个关卡节点增加圆形场景与玩法缩略图；锁定时保留预览并在角落显示小锁，编号、通关星级分别叠放在图内。缩略图用现有场景与代表元素合成，位于 `assets/storybook/level-previews.png`。
- 六款透明障碍和六枚章节插画；第1章碰撞依据障碍透明轮廓，云门空洞可穿过。
- 无尽模式另用 `gpt-image-2` 生成六款专属障碍插画，包含祥云、雷云、月轮、玉山、云柱和月火珠。保持透明原图比例绘制，并以相同尺寸与 alpha 轮廓参与碰撞，不将山体、云柱拉伸至地面。
- 后续五章各8关，具有独立名称、路线与机制配置：风场、冰霜预警、星桥虚实、玉兔引路、月门组合。后续章节场景仍复用公共美术，尚未逐章精修插画。
- 闯关和无尽模式均支持每局一次激励视频复活。无尽模式保留本局全部得分，从最近已通过障碍的安全位置继续；首个障碍前死亡也可恢复。复活前倒计时2秒、恢复后保护2秒，第二次死亡直接结算。取消、未看完或广告不可用不会发放复活。
- 闯关正式起飞和进入下一关之前播放1.8秒路线准备倒计时（3、2、1各0.5秒，最后提示“起飞”0.3秒）；倒计时中障碍冻结，计时结束再起飞。暂停后继续飞行仍保留3秒倒计时。
- 闯关星级、解锁进度、月光和无尽纪录在微信小游戏使用本机 `wx` 存储；桌面浏览器预览保存在当前站点的浏览器存储中。两处记录互不自动同步，不依赖后端。写入失败会保留当次会话进度并提示。

## 打开与构建

用 Cocos Dashboard 导入本目录，选择 Creator 3.8.8，打开 `assets/scenes/MoonPalace.scene`。

```powershell
CocosCreator.exe --project <工程绝对路径> --build "configPath=./build-config/wechatgame.json"
CocosCreator.exe --project <工程绝对路径> --build "configPath=./build-config/web-mobile.json"
```

在微信开发者工具导入 `build/wechatgame`，类型为「小游戏」。已配置 AppID `wx8a688a48f607672d`。网页构建位于 `build/web-mobile`，可在该目录运行 `python -m http.server 8000` 预览。

`assets/storybook.meta` 通过 `bundleConfigID` 关联 `settings/v2/packages/builder.json` 的 Creator 3.8.8 配置。微信构建会将插画放入 `subpackages/storybook`；网页构建保留本地资源包。当前测得主包3,632,044字节（约3.46 MiB），插画分包3,851,704字节（约3.67 MiB），分别低于微信4 MiB限制。不要只修改生成后的构建目录。

微信启动页模板在 `build-templates/wechatgame/`，重新构建后仍会保留。公共界面主要由 `MoonStage.ts` 在运行时创建；场景中的 `MoonFlight` 组件配置角色、音频和广告位。

启动过程统一使用月宫画卷，移除了星空加载界面。进度条显示数字百分比；引擎加载后延续当前进度，按分包下载与21项插画资源的完成情况推进，全部就绪后显示100%并进入首页。首帧绘制事件缺失时，250毫秒后也会继续进入首页，避免卡在加载阶段。`assets/art/startup-moon.jpg` 与微信启动图保持一致，避免加载中切换画面。

旧星空底图 `moon-sky.jpg`、旧启动海报 `splash-moon.png` 已删除；场景初始背景也改用月宫画卷，构建检查会确认旧素材没有进入微信包。当前已上传体验版仍是1.0.2；本次修改已本地构建和刷新开发者工具，尚未上传到微信体验版。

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
| 根据关卡配置合成缩略图集 | `tools/prepare_level_previews.py` |

插画使用 imagegen 的 CLI/API 模式、`gpt-image-2`，生图服务为用户指定的第二接口 `https://api.apexapi.roixw.com/v1`。透明贴图采用纯色底生成后去底，原件和处理结果均保存在工程中。运行游戏不需要生图 API 或密钥。

## 检查

Node.js 24：

```powershell
npm test
```

24项测试覆盖全部48关的自然通关与收集目标、碰撞轮廓、星桥与冰霜预警、边界、暂停、闯关/无尽检查点复活、设备存储、半秒分段倒计时、存档兼容和广告取消/完成。第一章另含限频点按回放、30/60/120 FPS、多屏幕边界、固定高度反例、三星组合及最远进度迁移测试。

第一章的[全收集通关回放](tests/fixtures/chapter-one-replays.json)由[离线验证器](tools/record_chapter_one.cjs)生成，以100毫秒为决策步长、点按间隔至少200毫秒。验证器只生成测试输入，不参与游戏运行。

构建后可运行浏览器检查（需要 Python、Pillow、Playwright 和 Chrome，Chrome 路径见脚本）：

```powershell
python tools/check_storybook_preview.py
python tools/check_wechat_build.py
python tools/check_level_previews_and_endless.py
```

第一个脚本用真实点击检查首页至开局、暂停和复活弹窗，并模拟第1章8关完成，覆盖手机和平板尺寸；第二个检查微信分包、AppID、启动页模板持久化，并用 WebGL 渲染手机和平板启动页。截图和报告在 `output/verification/`。

`check_level_previews_and_endless.py` 额外检查六章缩略图映射、锁定/解锁、星级不遮挡、小屏和平板、无尽模式14分死亡后的广告取消/完成/不可用及一次复活限制。广告成功/取消分支用模拟微信 SDK 经过实际广告服务验证，不代表真实广告位已配置。证据保存在 `output/level-previews/`。

本次 TypeScript 检查、17项 Node 测试、22项安全用例、50项缩略图/比例/括线/进度/广告浏览器用例，以及全流程和性能检查报告位于 `output/gameplay-update/`。微信小游戏构建与启动资源加载检查通过，启动进度到100%；后续微信自动化运行句柄中断，最新包的本机存档流程未完成验证。奖励视频测试使用模拟 SDK，生产广告位仍须配置。Chrome 性能模拟不能替代手机真机验收。

## 素材许可

部分原有角色、云层和音频来自课程资料所链接的[教程素材](https://github.com/leechenxiang/bajie-wont-fly/tree/99cf856a843d8da22ecfc8670c5135bc7eaa7be7/assets/game/art)。中文使用 Noto Sans SC 字体子集，许可证见 `licenses/NotoSansSC-OFL.txt`。
