# changeFly

《嫦娥冲上月》的 Cocos Creator **3.8.8** 微信小游戏工程，采用 Q 萌国风绘本风格。点击屏幕或按空格让嫦娥上升，停止点击后下落。包含章节闯关与无尽飞行。

## 当前完成范围

- 首页主按钮首次直接起飞，之后续玩已解锁的最远关卡，全部通关后进入第 48 关。也可从首页选择章节或进入无尽模式。
- 六章分别在进度达到第 1、9、17、25、33、41 关时解锁。旧档关卡与星级保留。旧字段 `best` 混合了两种模式的成绩，原值保留。无尽纪录从新字段 `endlessBest` 单独起算。
- 连续两门从门心附近安全穿过会显示「完美 2 连击」。普通通过、擦边或碰撞会打断连击。连击不加分，也不影响星级。
- 48 关共有 1,026 道门、799 枚月华和 176 波攻击。第 1、2 关保留 18 秒和 22 秒的入门节奏。从第 3 关开始，每道攻击门延长 3 秒，章末关约 50～60 秒。无尽模式不发射飞弹。
- 第二章前三关分别训练借风、逆风预判、走中路或贴边摘月。第三关有避开所有风险月华且零擦边的中路回放。
- 所有关卡通关得一星，收集至少 80% 月华并通关得两星，全收集且不复活通关得三星。通关即可继续下一关。失败后可免费重试，旧存档星级和解锁保留。
- 公共界面：插画首页、六章地图、八关路线、出发说明、暂停、结算、广告复活弹窗及主题启动页。
- 48个关卡节点增加圆形场景与玩法缩略图；锁定时保留预览并在角落显示小锁，编号、通关星级分别叠放在图内。缩略图用现有场景与代表元素合成，位于 `assets/storybook/level-previews.png`。
- 六款透明障碍和六枚章节插画；第1章碰撞依据障碍透明轮廓，云门空洞可穿过。
- 无尽模式另用 `gpt-image-2` 生成六款专属障碍插画，包含祥云、雷云、月轮、玉山、云柱和月火珠。保持透明原图比例绘制，并以相同尺寸与 alpha 轮廓参与碰撞，不将山体、云柱拉伸至地面。
- 后续五章各8关，具有独立名称、路线与机制配置：风场、冰霜预警、星桥虚实、玉兔引路、月门组合。后续章节场景仍复用公共美术，尚未逐章精修插画。
- 闯关和无尽模式均支持每局一次激励视频复活。无尽模式保留本局全部得分，从最近已通过障碍的安全位置继续；首个障碍前死亡也可恢复。复活前倒计时2秒、恢复后保护2秒，第二次死亡直接结算。取消、未看完或广告不可用不会发放复活。
- 闯关正式起飞和进入下一关之前播放1.8秒路线准备倒计时（3、2、1各0.5秒，最后提示“起飞”0.3秒）；倒计时中障碍冻结，计时结束再起飞。暂停后继续飞行仍保留3秒倒计时。
- 闯关星级、解锁进度、月光和无尽纪录在微信小游戏使用本机 `wx` 存储；桌面浏览器预览保存在当前站点的浏览器存储中。两处记录互不自动同步，不依赖后端。写入失败会保留当次会话进度并提示。

## 攻击门

[查看 16 秒游戏回放](output/attacks/attacks.mp4) · [四种攻击的预警和飞行画面](output/attacks/overview.jpg) · [击中瞬间](output/attacks/impact-burst.jpg)

画面为 Web 构建按测试输入逐帧录制，音轨按游戏事件混合音效，未加入背景音乐。前四段依次展示焰珠、冰珠、锁定星弹和冰火夹击，最后一段展示被焰珠击中。

| 首次出现 | 攻击 | 躲避方式 |
| --- | --- | --- |
| 1-3 | 下方焰珠 | 红线亮起，轻点升到上方 |
| 1-4 | 上方冰珠 | 蓝线亮起，松手下落 |
| 1-6 | 锁定星弹 | 紫线锁定当时的高度后换位，飞弹不会追踪 |
| 1-7 | 冰火夹击 | 同时发射两枚，从中间的空隙穿过 |

发射门抵达前 2.25 秒开始预警，剩余 1.8 秒时锁定，距离角色 218 像素时发射。弹体在屏幕上的水平速度为每秒 405 像素。仅实心弹核参与连续碰撞，光晕和尾迹无伤害。暂停和继续倒计时会冻结攻击。复活时取消蓄力并清除弹体，保护期间跳过整波攻击。

## 打开与构建

用 Cocos Dashboard 导入本目录，选择 Creator 3.8.8，打开 `assets/scenes/MoonPalace.scene`。

```powershell
CocosCreator.exe --project <工程绝对路径> --build "configPath=./build-config/wechatgame.json"
CocosCreator.exe --project <工程绝对路径> --build "configPath=./build-config/web-mobile.json"
```

在微信开发者工具导入 `build/wechatgame`，类型为「小游戏」。已配置 AppID `wx8a688a48f607672d`。网页构建位于 `build/web-mobile`，在项目根目录运行 `python -m http.server 8190 --bind 127.0.0.1 --directory build/web-mobile` 后访问 `http://127.0.0.1:8190/`。

`assets/storybook.meta` 通过 `bundleConfigID` 关联 `settings/v2/packages/builder.json` 的 Creator 3.8.8 配置。微信构建会将插画放入 `subpackages/storybook`，网页构建保留本地资源包。攻击版主包 3,735,442 字节，插画分包 4,070,764 字节，分包距 4 MiB 上限还剩 123,540 字节。

微信启动页模板在 `build-templates/wechatgame/`，重新构建后仍会保留。公共界面主要由 `MoonStage.ts` 在运行时创建；场景中的 `MoonFlight` 组件配置角色、音频和广告位。

启动过程统一使用月宫画卷。进度按分包下载与 22 项资源的完成情况推进，全部就绪后显示 100% 并进入首页。首帧绘制事件缺失时，250 毫秒后也会继续进入首页。`assets/art/startup-moon.jpg` 与微信启动图保持一致。

本次已完成 Web 和微信小游戏本地构建。微信开发者工具已重新编译并核对[首页](output/attacks/wechat-home.png)、选关、[第 3 关](output/attacks/wechat-ember.png)和[第 4 关](output/attacks/wechat-frost.png)的出发说明。微信自动化接口超时，全关回放仅在本地逻辑和 Web 端完成。真机和真实广告位仍需验收。尚未上传体验版或正式发布。

**激励视频广告位尚未配置**。选中场景 Canvas，在 `MoonFlight.rewardedVideoAdUnitId` 填写 `adunit-…`。广告未配置或未就绪时隐藏复活入口，保留免费重试。浏览器验收中的广告取消和完成使用模拟 SDK。

**试玩统计默认留在本机**。仅保存累计计数及最近 96 个事件，微信上报默认关闭。打开[离线登记页与验收报告](output/playtest/index.html)，按[操作说明](output/playtest/README.md)记录首次试玩。真人招募和次日回访尚未开展。

## 代码与素材

| 内容 | 路径 |
| --- | --- |
| 飞行、碰撞、检查点和机制 | `assets/scripts/Flight.ts` |
| 发射器、预警、弹体和击中特效 | `assets/scripts/AttackFX.ts`、`tools/prepare_attack_fx.py` |
| 公共 UI、地图与障碍显示 | `assets/scripts/MoonStage.ts` |
| 输入、页面流程、音频与资源加载 | `assets/scripts/MoonFlight.ts` |
| 六章48关配置 | `assets/scripts/LevelCatalog.ts` |
| 进度与广告 | `assets/scripts/ProgressStore.ts`、`assets/scripts/RewardedAdService.ts` |
| 本机试玩统计 | `assets/scripts/PlayMetrics.ts` |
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

本轮 47 项测试通过，覆盖 48 关通关与收集、攻击时序、弹体碰撞、暂停与复活、完美与擦边、连击、章节解锁、存档迁移、广告回调和本机统计。

[六章回放](tests/fixtures/)由[离线验证器](tools/record_chapter_one.cjs)生成。每 100 毫秒决策一次，点按间隔至少 200 毫秒。运行 `node tools/record_chapter_one.cjs --check` 验证输入，使用 `--missing` 重新生成失效回放。构建网页后可用 `python tools/record_attack_showcase.py` 和 FFmpeg 录制演示。

本地双端构建后，[画布检查](output/attacks/checks.json) 191 项、[浏览器功能检查](output/attacks/browser-report.json) 39 项全部通过。自动回放 48 关共取得 144 星。[逻辑压力测试](output/attacks/logic-stress.json)覆盖 432 组关卡回放和 20 万次随机操作。[微信构建检查](output/attacks/wechat-build-report.json)覆盖包体、分包与启动模板。

[冰火夹击帧间隔](output/attacks/attack-timing.json)在桌面 Chrome 的三种视口中测量，每种回放第 1 章第 7 关首波攻击 3 次，按每次动画帧回调推进 1/60 秒游戏时间。三组攻击期间的帧间隔第 95 百分位均为 16.8 毫秒。真人通过率和手机性能仍需单独测量。

[复跑命令与报告](output/playtest/README.md#本地自动验收)需要 Python、Pillow、Playwright 和 Chrome。先运行微信构建检查，再使用相同的输出目录检查启动页衔接。微信自动化验收可用 `node tools/acceptance_wechat_flow.js` 生成带回放数据的独立函数。该流程使用内存存档隔离测试数据。

## 素材许可

部分原有角色、云层和音频来自课程资料所链接的[教程素材](https://github.com/leechenxiang/bajie-wont-fly/tree/99cf856a843d8da22ecfc8670c5135bc7eaa7be7/assets/game/art)。中文使用 Noto Sans SC 字体子集，许可证见 `licenses/NotoSansSC-OFL.txt`。 商用投放前需核实原课程素材的商业使用授权。
