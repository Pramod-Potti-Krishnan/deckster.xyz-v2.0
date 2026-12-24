"""QA Mini only. Boot the exact local Next artifact inside the network-denied profile.
The host header is a fixture. The TCP destination is always the same IPv4 loopback listener.
Only aggregate status is printed. Never supply a real session, secret or user record.
"""
from pathlib import Path
import signal,subprocess as sp,os,time,json,shutil,re,hashlib,secrets,http.client,socket,sys
base=Path.cwd().resolve()
assert str(base).startswith('/private/tmp/av-offline-check.') and base.name=='next-run'
assert (base/'.isolated-test-root').is_dir() and not list(base.glob('.env*')) and not (base/'.git').exists()
stock='65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'
host='deckster-xyz-uat.vercel.app'
port=43819
build=(base/'.next/BUILD_ID').read_text().strip()
env={'HOME':str(base/'home'),'TMPDIR':str(base/'tmp'),'PATH':str(base/'bin')+':/usr/bin:/bin',
     'NODE_ENV':'production','NEXT_TELEMETRY_DISABLED':'1','NEXTAUTH_SECRET':secrets.token_hex(32),
     'NEXTAUTH_URL':'http://127.0.0.1:'+str(port),'VERCEL_PROJECT_PRODUCTION_URL':host,
     'NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION':stock,'TZ':'UTC','STUDIO_VOICE_READY_PLAYBACK_ENABLED':'true',
     'STUDIO_AVATAR_UAT_HUMAN_CALL_ENABLED':'true','STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED':'true'}
for flag in 'V4_SHELL CHAT_V2 VOICE_CALL VOICE_CALL_CC_ENABLED PROFILE_COMPANIONS_ENABLED AVATAR_CAST_ENABLED AVATAR_CLAY_SETTING_ENABLED VOICE_PRESENTER_PROFILE_ENABLED VOICE_TIMING_SIGNAL_ENABLED'.split():
    env['NEXT_PUBLIC_STUDIO_'+flag]='true'
def guard():
    free=sp.check_output(['/usr/bin/memory_pressure','-Q'],text=True)
    assert int(re.search(r'free percentage: (\d+)%',free)[1])>=25 and shutil.disk_usage('.').free>=8*1024**3
guard()
profile='(version 1)\n(allow default)\n(deny network*)\n(allow network-bind (local tcp "localhost:%d"))\n(allow network-inbound (local tcp "localhost:%d"))\n(deny file-write*)\n(allow file-write* (subpath %s))\n(allow file-write* (literal "/dev/null"))'%(port,port,json.dumps(str(base)))
tools=['/usr/bin/sandbox-exec','-p',profile,'bin/node']
# Only a synthetic identity for this ephemeral local NextAuth issuer.
code="""require('next-auth/jwt').encode({secret:process.env.NEXTAUTH_SECRET,maxAge:1800,token:{sub:'offline-fixture',id:'offline-fixture',name:'QA',email:'qa@example.invalid',approved:true,entitlementCheckedAt:Date.now(),tier:'free'}}).then(v=>process.stdout.write(v))"""
token=sp.check_output(tools+['-e',code],env=env,text=True,timeout=8)
cookie='next-auth.session-token='+token+'; __Secure-next-auth.session-token='+token
def query(path, method='GET', auth=False, etag=None, hosted=True):
    assert path.startswith('/') and not path.startswith('//')
    assert proc.poll() is None
    conn=http.client.HTTPConnection('127.0.0.1',port,timeout=12)
    headers={'Host':host if hosted else '127.0.0.1:'+str(port)}
    if auth:headers['Cookie']=cookie
    if etag:headers['If-None-Match']=etag
    try:
        conn.request(method,path,headers=headers)
        response=conn.getresponse()
        return response.status,response.read(),response.getheader('ETag')
    finally:conn.close()
def control():
    with socket.socket() as s:s.bind(('127.0.0.1',port))
    with socket.socket() as trap:
        trap.bind(('127.0.0.1',0));trap.listen()
        test="""const s=require('net').connect(+process.argv[1],'127.0.0.1');s.on('connect',()=>process.exit(4));s.on('error',e=>process.exit(e.code==='EPERM'||e.code==='EACCES'?0:5))"""
        sp.run(tools+['-e',test,str(trap.getsockname()[1])],env=env,timeout=6,check=True)
control()
previous=globals().get('fixture_previous')
if previous:
    assert re.fullmatch(r'[0-9a-f]{64}',previous) and previous!=stock
    env.update(STUDIO_AVATAR_CAST_SERVICE_ENABLED='true',AVATAR_SPAWN_SERVICE_URL='https://avatar-spawn-uat.up.railway.app',AV_OFFLINE_PRIOR=previous)
    tools.extend(['--require','./scripts/avatar/offline/pair-fixture.cjs'])
print('sandbox outbound control passed',flush=True)
with open('boot.log','w') as log:
 proc=sp.Popen(tools+['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',str(port)],stdout=log,stderr=sp.STDOUT,env=env,start_new_session=True)
 try:
    for _ in range(50):
        time.sleep(.2)
        try:
            ready=query('/api/avatar/cast/status')
            if ready[0]==200:break
        except ConnectionError:pass
    else:raise ValueError('no boot')
    assert json.loads(ready[1])=={'service':bool(previous)}
    if previous:
        counts={'200':0,'304':0,'fallback':0,'denied':0}
        def verify(revision,name,size=None,sha=None):
            path='/api/avatar/cast/'+revision+'/'+name
            status,data,tag=query(path)
            expected=(base/'public/companions/cast'/stock/name).read_bytes()
            if revision==previous:
                if name=='bob/motion/manifest.json':expected+=b'\n'
                if name=='catalog.json':expected=expected.replace(stock.encode(),previous.encode())
            assert status==200 and data==expected and tag=='"'+hashlib.sha256(data).hexdigest()+'"',(status,name)
            if sha:assert len(data)==size and hashlib.sha256(data).hexdigest()==sha
            counts['200']+=1
            assert query(path,etag=tag)[0]==304
            counts['304']+=1
        for rev in (stock,previous):
            verify(rev,'catalog.json')
            inventory=(base/'scripts/avatar/F3/installed'/rev/'inventory.tsv').read_bytes()
            assert hashlib.sha256(inventory).hexdigest()==rev
            entries=inventory.decode().splitlines()
            assert len(entries)==6475
            for n,line in enumerate(entries):
                name,size,sha=line.split('\t')
                if n%64==0:guard()
                verify(rev,name,int(size),sha)
            print('All stock bytes verified',rev,len(entries),flush=True)
            assert set((base/'qa-proxy-calls.txt').read_text().splitlines())=={'service'}
        for mode in ('offline','wrong'):
            (base/'qa-fault.txt').write_text(mode)
            for rev in (stock,previous):
                verify(rev,'bob/motion/manifest.json')
        (base/'qa-fault.txt').write_text('both')
        assert query('/api/avatar/cast/'+stock+'/bob/motion/manifest.json')[0]==404
        (base/'qa-fault.txt').write_text('ok')
        assert query('/api/avatar/cast/'+'0'*64+'/bob/motion/manifest.json')[0]==404
        verify(previous,'bob/motion/manifest.json')
        logrows=(base/'qa-proxy-calls.txt').read_text().splitlines()
        counts.update(fallback=logrows.count('fallback'),service=logrows.count('service'),denied=logrows.count('rejected'))
        print(json.dumps(dict(scope='Built Studio with in-memory stock transport',build=build,previous=previous,counts=counts)),flush=True)
        assert counts['fallback']==9 and not counts['denied'] and counts['service']==2*counts['200']+1
        sys.exit(0)
    report={'build':build,'static':0,'304':0,'pilot':{},'dark':{},'shell':{},'network':'denied','stock':'preseal','provider':0}
    for route in ('/builder','/settings/profile'):
        report['shell'][route]=[query(route,auth=auth,hosted=False)[0] for auth in (False,True)]
    for route in ('/api/avatar/spawn/current','/api/studio/voice/realtime/session','/api/avatar/does-not-exist'):
        report['dark'][route]=query(route,'GET',True)[0]
    for actor in 'maya arjun gabe kofi hana noor lucia dottie'.split():
        route='/api/avatar/pilot/'+('maya-call/motion/rest.webp' if actor=='maya' else 'human-call/'+actor+'/motion/behavior/rest.webp')
        report['pilot'][actor]=[query(route,'HEAD',False)[0],query(route,'HEAD',True)[0],query(route,'GET',True)[0]]
    inventory=(base/'qa-stock/candidate-inventory.tsv').read_bytes()
    assert hashlib.sha256(inventory).hexdigest()==stock
    for line in inventory.decode().splitlines():
        name,n,digest=line.split('\t')
        if not name.endswith(('/portrait-256.webp','/manifest.json')):continue
        path='/companions/cast/'+stock+'/'+name
        status,data,tag=query(path)
        assert status==200 and hashlib.sha256(data).hexdigest()==digest
        report['static']+=1
        if tag and query(path,etag=tag)[0]==304:report['304']+=1
        if report['static']%20==0:guard()
    print(json.dumps(report),flush=True)
    assert all(v==[307,200] for v in report['shell'].values())
    assert all(v==404 for v in report['dark'].values())
    assert all(v==[404,204,200] for v in report['pilot'].values())
    assert report['static']==report['304']==74
    if '--shell' in sys.argv:
        # Only the signed-in views of this disposable synthetic QA user, never
        # response headers, server code, source maps, credentials or user media.
        out=base/'offline-shell'/build
        out.mkdir(exist_ok=True,parents=True)
        for route,filename in [('/builder','builder.html'),('/settings/profile','profile.html')]:
            status,html,_=query(route,auth=True,hosted=False)
            assert status==200 and token.encode() not in html and env['NEXTAUTH_SECRET'].encode() not in html
            assert b'<head>' in html and b'/_next/static/' in html
            (out/filename).write_bytes(html)
        for src in (base/'.next/static').rglob('*'):
            if src.suffix not in {'.js','.css','.woff2','.woff'}:continue
            assert not src.is_symlink() and src.is_file()
            name=src.relative_to(base/'.next')
            data=src.read_bytes()
            assert token.encode() not in data and env['NEXTAUTH_SECRET'].encode() not in data
            (out/name).parent.mkdir(parents=True,exist_ok=True)
            (out/name).write_bytes(data)
        rows=[(str(p.relative_to(out)),hashlib.sha256(p.read_bytes()).hexdigest()) for p in sorted(out.rglob('*')) if p.is_file() and p.name!='files.json']
        (out/'files.json').write_text(json.dumps(dict(build=build,files=rows)))
 finally:
    if proc.poll() is None:
        os.killpg(proc.pid,signal.SIGTERM)
        proc.wait(timeout=8)
