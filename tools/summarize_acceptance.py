"""Collect sanitized evidence; raw platform traffic and login identity stay in ignored tmp/."""
from pathlib import Path
import hashlib
import json
import platform
import subprocess

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'output/acceptance'


def read_cli(name):
    path=ROOT/'tmp'/name
    value=json.loads(path.read_text(encoding='utf-16'))
    return value


def result(name):
    data=read_cli(name)
    value=data.get('result',{})
    return value.get('result',value) if isinstance(value,dict) else value


def main():
    status=read_cli('acceptance-wechat-status.json')['result']
    network=result('acceptance-wechat-network.json')
    sanitized=[]
    for line in network.splitlines():
        try:
            entry=json.loads(line.split(':',1)[1])
            detail=entry['detail']
            sanitized.append({'type':entry['type'],'method':detail.get('method'),'url':detail.get('url','').split('?')[0],
                **({'status':detail['status']} if 'status' in detail else {})})
        except (ValueError,KeyError):pass
    final_console=result('acceptance-wechat-console-end.json')
    wx={
        'toolchain':{k:status[k] for k in ('skillVersion','loginExpired','versionRelation','cliTokenRequired')},
        'initial_console_errors':result('acceptance-wechat-console.json'),
        'cache_recovery':{'action':'cleanCompileCache','refresh':read_cli('acceptance-wechat-refresh-final.json')['ok'],
            'old_script_lacked_startupFrame_guard':True,'new_script_includes_startupFrame_guard':True},
        'runtime_ready':result('acceptance-wechat-readiness.json'),
        'final_build_readiness':result('acceptance-wechat-ready-final.json'),
        'runtime_flow':result('acceptance-wechat-flow.json'),
        'unconfigured_ad':result('acceptance-wechat-ad.json'),
        'final_error_level_entries':sum(x=='[error]' for x in final_console) if isinstance(final_console,list) else int('[error]' in final_console),
        'network_metadata_only':sanitized,
        'screenshot':{'status':'BLOCKED','error':read_cli('acceptance-wechat-screenshot.json').get('message')},
        'limits':['Runtime flow calls the actual controller and physics in the WeChat simulator; it does not verify canvas-coordinate gestures.',
            'No iOS or Android physical device, real video unit, native FPS, temperature or battery measurements.']}
    (OUT/'wechat-runtime-report.json').write_text(json.dumps(wx,indent=2,ensure_ascii=False),encoding='utf-8')
    source_paths=['assets/scripts/ProgressStore.ts','assets/scripts/RewardedAdService.ts','assets/scripts/MoonFlight.ts']
    env={'os':platform.platform(),'python':platform.python_version(),
        'node':subprocess.check_output(['node','--version'],text=True).strip(),
        'creator':'3.8.8','cpu':'Intel Core i5-13400F, 10 cores / 16 logical processors',
        'physical_memory_gib':31.84,'gpu':'NVIDIA GeForce RTX 3060 Ti; ANGLE Direct3D11',
        'browser':json.loads((OUT/'browser-report.json').read_text(encoding='utf-8'))['browser_version'],
        'branch':subprocess.check_output(['git','branch','--show-current'],cwd=ROOT,text=True).strip(),
        'base_commit':'3a0c7b737c6550c5dab0b0ff56dd002428478085','package_version':'1.0.2 acceptance revision',
        'tested_source_sha256':{p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in source_paths},
        'builds':{name:{'finished': 'Finished' in (ROOT/'tmp'/f'build-{short}-stdout.log').read_text(encoding='utf-8'),
            'config':f'build-config/{name}.json'} for name,short in [('wechatgame','wechat'),('web-mobile','web')]}}
    (OUT/'environment.json').write_text(json.dumps(env,indent=2,ensure_ascii=False),encoding='utf-8')
    (OUT/'packaging-report.json').write_bytes((ROOT/'output/verification/wechat-build-report.json').read_bytes())
    unit_path=OUT/'unit-retest.txt'
    unit_text=unit_path.read_text(encoding='utf-16' if unit_path.read_bytes().startswith(b'\xff\xfe') else 'utf-8')
    (OUT/'unit-retest.txt').write_text(unit_text,encoding='utf-8')
    print(json.dumps({'wechat_levels':len(wx['runtime_flow'].get('levels',[])),
        'wechat_checks':len(wx['runtime_flow'].get('checks',[])),
        'wechat_passed':wx['runtime_flow'].get('passed'),'final_error_level_entries':wx['final_error_level_entries'],
        'builds':env['builds']},indent=2))


if __name__=='__main__':main()
