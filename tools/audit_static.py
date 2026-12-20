"""Defensive source/package audit. Never prints matched credential values."""
from pathlib import Path
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output/acceptance'
BUILD = ROOT / 'build/wechatgame'
TEXT = {'.ts','.js','.cjs','.mjs','.json','.md','.py','.yaml','.yml','.toml','.html','.css','.txt','.xml','.meta','.scene'}
PATTERNS = {
    'api-secret': re.compile(rb'\bsk-(?:proj-)?[A-Za-z0-9_-]{28,}'),
    'github-token': re.compile(rb'\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}'),
    'private-key': re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    'aws-access-key': re.compile(rb'\bAKIA[A-Z0-9]{16}\b'),
}


def scan(files):
    findings=[]
    count=0
    for p in files:
        if not p.is_file() or p.suffix.lower() not in TEXT: continue
        count+=1
        data=p.read_bytes()
        for kind,pattern in PATTERNS.items():
            matches=list(pattern.finditer(data))
            if matches:findings.append({'path':p.relative_to(ROOT).as_posix(),'kind':kind,'count':len(matches)})
    return {'text_files':count,'findings':findings}


def main():
    tracked=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z'],cwd=ROOT).decode('utf-8').split('\0')
    source=[ROOT/p for p in tracked if p and not p.startswith('output/')]
    source+=list((ROOT/'tools').glob('audit*'))+[ROOT/'tools/acceptance_browser.py']
    source=list(set(source))
    files=sorted(p for p in BUILD.rglob('*') if p.is_file())
    source_scan=scan(source)
    package_scan=scan(files)
    firstparty=list((ROOT/'assets/scripts').glob('*.ts'))+list((ROOT/'build-templates/wechatgame').glob('*.js'))
    code='\n'.join(p.read_text(encoding='utf-8') for p in firstparty)
    dangerous=re.findall(r'\beval\s*\(|new\s+Function\s*\(|\bexec\s*\(|\binnerHTML\s*=',code)
    sensitive_apis=sorted(set(re.findall(r'\b(?:getLocation|chooseLocation|getUserProfile|getUserInfo|chooseImage|chooseMedia|startRecord|requestPayment|requestSubscribeMessage|uploadFile|connectSocket|login)\s*\(',code)))
    external_urls=sorted(set(re.findall(r'https?://[^\s\'"<>`]+',code)))
    prohibited=[p.relative_to(BUILD).as_posix() for p in files if
        p.suffix.lower() in {'.map','.pem','.key','.p12','.pfx','.log','.env'} or
        p.name.startswith('.env') or any(x in p.parts for x in ('.git','node_modules','output'))]
    package=json.loads((ROOT/'package.json').read_text(encoding='utf-8'))
    project=json.loads((BUILD/'project.config.json').read_text(encoding='utf-8'))
    game=json.loads((BUILD/'game.json').read_text(encoding='utf-8'))
    manifest={p.relative_to(BUILD).as_posix():{'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in files}
    totals={'file_count':len(files),'bytes':sum(p.stat().st_size for p in files)}
    report={'base_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
        'source_credentials':source_scan,'package_credentials':package_scan,
        'firstparty_dynamic_execution':dangerous,'firstparty_sensitive_apis':sensitive_apis,
        'firstparty_external_urls':external_urls,'unwanted_package_files':prohibited,
        'declared_runtime_dependencies':package.get('dependencies',{}),
        'dependency_audit':'No declared npm runtime dependencies or lockfile; no npm audit result is claimed. Cocos/WeChat SDK CVEs require upstream review.',
        'url_validation_enabled':project['setting']['urlCheck'],'appid':project['appid'],
        'permissions':game.get('permission',{}),'request_timeouts':game.get('networkTimeout',{}),
        'package':totals,
        'limitations':['Pattern scan is not proof of absence of every secret.',
            'No backend, payments, login or ranking service is implemented; server penetration tests are not applicable.',
            'Progress is a local single-player save, not a server-authoritative anti-cheat system.',
            'Engine and platform runtime code is outside the first-party code review; no full vendor vulnerability assessment.']}
    report['passed']=not(source_scan['findings'] or package_scan['findings'] or dangerous or sensitive_apis or prohibited or external_urls) and project['setting']['urlCheck']
    OUT.mkdir(parents=True,exist_ok=True)
    (OUT/'static-security.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
    (OUT/'wechat-build-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    print(json.dumps(report,ensure_ascii=True,indent=2))
    if not report['passed']:raise SystemExit(1)


if __name__=='__main__':main()
