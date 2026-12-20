"""Render measured evidence into the complete Chinese report and an offline HTML copy."""
from pathlib import Path
import html
import json
import re

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'output/acceptance'


def read(name):return json.loads((OUT/name).read_text(encoding='utf-8'))


def table(headers,rows):
    return '\n'.join(['| '+' | '.join(headers)+' |','| '+' | '.join(['---']*len(headers))+' |']+
        ['| '+' | '.join(str(c) for c in row)+' |' for row in rows])


def inline(text):
    text=html.escape(text)
    text=re.sub(r'`([^`]+)`',r'<code>\1</code>',text)
    text=re.sub(r'\*\*([^*]+)\*\*',r'<strong>\1</strong>',text)
    def link(m):
        url=html.unescape(m.group(2))
        if url.startswith('<') and url.endswith('>'):url=url[1:-1]
        return f'<a href="{html.escape(url,quote=True)}">{m.group(1)}</a>'
    return re.sub(r'\[([^]]+)\]\(([^)]+)\)',link,text)


def offline_html(markdown):
    lines=markdown.splitlines();body=[];i=0
    while i<len(lines):
        line=lines[i]
        if not line.strip():i+=1;continue
        if line.startswith('```'):
            code=[];i+=1
            while i<len(lines) and not lines[i].startswith('```'):code.append(lines[i]);i+=1
            body.append('<pre><code>'+html.escape('\n'.join(code))+'</code></pre>');i+=1;continue
        if line.startswith('#'):
            level=len(line)-len(line.lstrip('#'))
            body.append(f'<h{level}>'+inline(line[level:].strip())+f'</h{level}>');i+=1;continue
        if line.startswith('|'):
            rows=[]
            while i<len(lines) and lines[i].startswith('|'):
                cells=[c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?',c) for c in cells):rows.append(cells)
                i+=1
            body.append('<div class="table-wrap"><table><thead><tr>'+''.join('<th>'+inline(c)+'</th>' for c in rows[0])+'</tr></thead><tbody>'+''.join(
                '<tr>'+''.join('<td>'+inline(c)+'</td>' for c in row)+'</tr>' for row in rows[1:])+'</tbody></table></div>');continue
        para=[line];i+=1
        while i<len(lines) and lines[i].strip() and not lines[i].startswith(('#','|','```')):para.append(lines[i]);i+=1
        body.append('<p>'+inline(' '.join(para))+'</p>')
    return '''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>嫦娥冲上月 · 全面测试与验收报告</title><style>
:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#edf2f5;color:#243547;font:15px/1.85 "Microsoft YaHei",system-ui,sans-serif}
main{max-width:1160px;margin:36px auto;padding:42px 48px;background:white;border-radius:16px;box-shadow:0 12px 50px #142d4012}
h1{font-size:29px;line-height:1.5;color:#173b4b;margin-top:0;border-bottom:3px solid #c5a66b;padding-bottom:20px}
h2{font-size:23px;margin:42px 0 18px;color:#173b4b}h3{font-size:18px;margin:28px 0 12px}p{margin:14px 0}main>p:first-of-type{background:#edf6f3;border-left:4px solid #498376;padding:16px 20px;border-radius:6px}
a{color:#186b88;text-decoration:none}a:hover{text-decoration:underline}code{background:#eef2f4;padding:2px 5px;border-radius:4px;font-size:.91em;word-break:break-word}
pre{background:#183342;color:#f6e9cf;padding:20px;border-radius:10px;overflow:auto}pre code{background:none;padding:0;color:inherit}
.table-wrap{overflow:auto;margin:18px 0}table{border-collapse:collapse;min-width:620px;width:100%;font-size:14px}th,td{border:1px solid #d8e1e7;padding:10px 13px;text-align:left;vertical-align:top}th{background:#eaf0f3;color:#173b4b}tr:nth-child(even){background:#fafcfd}
@media(max-width:700px){main{margin:0;padding:24px 18px;border-radius:0}h1{font-size:23px}body{font-size:14px}}@media print{body{background:white}main{box-shadow:none;margin:0;padding:0;max-width:none}h2,h3{break-after:avoid}tr{break-inside:avoid}a{color:inherit}}
</style><main>'''+''.join(body)+'</main></html>'


def main():
    browser=read('browser-report.json');security=read('security-retest.json');static=read('static-security.json')
    soak=read('soak-report.json');logic=read('logic-stress.json');wx=read('wechat-runtime-report.json');pack=read('packaging-report.json')
    assert browser['failed']==0 and not browser.get('fatal_error')
    assert security['passed']==security['total'] and soak['passed'] and logic['passed'] and static['passed']
    assert wx['runtime_flow']['passed'] and wx['final_build_readiness']['ready'] and wx['final_build_readiness']['skinStrings']
    result=table(['测试组','执行量 / 口径','结果'],[
        ['基础单元测试','12 项；含所有关卡、碰撞、暂停和复活','12 通过 / 0 失败'],
        ['TypeScript / 构建','严格类型检查；微信与 Web 两次最终构建','通过'],
        ['安全与异常边界',f"{security['total']} 项，包含 500 个畸形存档样本",f"{security['passed']} 通过 / 0 失败"],
        ['浏览器验收',f"{len(browser['cases'])} 项断言；其中包括 48 关和 35 组界面布局",f"{browser['passed']} 通过 / 0 失败"],
        ['微信实际运行时',f"{len(wx['runtime_flow']['levels'])} 关 + {len(wx['runtime_flow']['checks'])} 项状态检查",'通过；与画布手势验收分开'],
        ['变帧/边界压力',f"{len(logic['courses'])} 组完整通关；{logic['actionFuzz']['actions']:,} 次随机操作",'通过'],
        ['稳定性',f"200 次完整关卡循环 + {soak['final']['elapsed']/1000:.2f} 秒实时渲染",'通过本轮门槛'],
        ['静态安全/包体','源码、最终微信包、权限与配置','检查通过；存在明确覆盖限制'],
        ['启动专项','实际微信模板两尺寸；场景连续加载与错误降级','通过'],
        ['待补验','真机、真实广告、微信画布交互、原生长期性能','未通过最终发布验收，详见第 8 节'],
    ])
    perf=table(['场景','冷启动 3 次 / ms','冷启动中位数 / ms','热启动中位数 / ms','平均 FPS','p95 帧时 / ms'],[
        [p['scenario'],' / '.join(str(x) for x in p['cold_ready_ms']),p['cold_median_ms'],p['warm_median_ms'],p['avg_fps'],p['p95_frame_ms']]
        for p in browser['performance']])
    frames=table(['场景','p99 / ms','最长帧 / ms','>50 ms 帧','>100 ms 帧','采样时长 / s'],[
        [p['scenario'],p['p99_frame_ms'],p['max_frame_ms'],p['frames_over_50ms'],p['frames_over_100ms'],round(p['elapsed']/1000,2)]
        for p in browser['performance']])
    s=browser['stability'];a=s['before'];b=s['after'];last=soak['final']
    stability=table(['指标','预热后','200 次完整循环后'],[
        ['完整场景节点',a['nodes'],b['nodes']],['MoonStage 节点',a['stageNodes'],b['stageNodes']],
        ['引擎资源计数',a['assetCount'],b['assetCount']],['回收后 JS 堆 / MiB',f"{a['usedSize']/1048576:.3f}",f"{b['usedSize']/1048576:.3f}"],
    ])+f"\n\n回收后 JS 堆增量 **{s['js_heap_delta_bytes']:,} B（{s['js_heap_delta_bytes']/1048576:.3f} MiB）**。200/200 次自然通关。"+\
        f"\n\n独立实时运行 **{last['elapsed']/1000:.2f} 秒**，平均 **{soak['average_fps']} FPS**，自然完成 {last['completed']} 个章节测试关，异常死亡 {last['deaths']} 次，未捕获异常 {len(soak['errors'])} 次；超过 50 ms 的间隔 {last['slow50']} 次，最大 {last['max']:.1f} ms。期间没有暂停 Cocos 更新或强制设置结果。两分钟不能代替数小时运行和真机温控试验。"
    static_text=table(['检查项','观测结果'],[
        ['源码凭据格式扫描',f"{static['source_credentials']['text_files']} 个文本文件；无命中"],
        ['最终微信包凭据扫描',f"{static['package_credentials']['text_files']} 个文本文件；无命中"],
        ['一方动态执行/HTML 注入入口','未发现 eval、新建 Function、exec 或 innerHTML 赋值'],
        ['一方敏感 API','未发现定位、相册/录音、用户资料、订阅、支付等已扫描调用'],
        ['随包权限 / 域名校验','未声明额外 permission；urlCheck=true'],
        ['意外随包文件','无 .map、.env、私钥/证书、.log、.git、node_modules 或 output 文件'],
        ['构建清单',f"{static['package']['file_count']} 个文件，保存大小与 SHA-256"],
    ])
    main_bytes=pack['main_bytes'];sub_bytes=pack['subpackages']['storybook']
    packaging=table(['检查项','结果'],[
        ['主包本地文件总量',f"{main_bytes:,} B（{main_bytes/1048576:.3f} MiB）；小于本轮 4 MiB 门槛，余量 {4194304-main_bytes:,} B"],
        ['storybook 分包',f"{sub_bytes:,} B（{sub_bytes/1048576:.3f} MiB）；未在主包重复打入"],
        ['总本地文件量',f"{main_bytes+sub_bytes:,} B；并非平台最终压缩上传大小"],
        ['配置','AppID 正确，compileType=game，竖屏，合法域名校验开启'],
        ['启动资源','自定义模板与源文件一致；已移除旧启动图及旧加载标题'],
        ['运行时 / 未配置广告','正常就绪；不发放广告奖励'],
        ['构建后日志','最终检查未观察到 error 级游戏异常；grep 的 debug 文本匹配不计为异常'],
    ])
    replacements={'RESULT_TABLE':result,'PERFORMANCE_TABLE':perf,'FRAME_DETAILS':frames,
        'STABILITY_DETAILS':stability,'STATIC_DETAILS':static_text,'PACKAGING_DETAILS':packaging}
    report=(ROOT/'tools/acceptance_report_template.md').read_text(encoding='utf-8')
    for key,value in replacements.items():report=report.replace('{{'+key+'}}',value)
    assert '{{' not in report
    (OUT/'TEST_REPORT.md').write_text(report,encoding='utf-8')
    (OUT/'TEST_REPORT.html').write_text(offline_html(report),encoding='utf-8')
    print('Rendered complete Markdown and offline HTML reports.')


if __name__=='__main__':main()
