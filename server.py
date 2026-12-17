#!/usr/bin/env python3
"""PrepOS single-owner HTTP API and private audio store. Python 3.10+, no dependencies."""
import argparse, contextlib, datetime, hashlib, hmac, http.cookies, json, mimetypes, os, pathlib, re, secrets, shutil, sqlite3, ssl, sys, threading, time, urllib.parse, uuid, zipfile
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from routes import resource_api

ROOT = pathlib.Path(__file__).resolve().parent
DATA = pathlib.Path(os.environ.get('PREPOS_DATA', ROOT/'.prepos')).resolve()
SIGN = secrets.token_bytes(32)
LOCK = threading.RLock()
CHUNK = 256 * 1024
BACKUP_DUE=threading.Event()
KINDS = {'profile','targets','tasks','drafts','versions','feedback','speaking','ratings','mistakes','scores','resources','uses','reviews','recovery','reasons','exercises'}
IMMUTABLE = {'versions','feedback','speaking','scores','targets','uses','recovery'}
SKILLS = {'listening','reading','writing','speaking'}
DIMS = ['答全要求','内容与段落','语气与场景','词汇与句式','反复语法问题','用时']
DAY = 86400

def now(): return int(time.time())
def encode(obj): return json.dumps(obj,ensure_ascii=False,separators=(',',':'))
def sha(t): return hashlib.sha256(t.encode()).hexdigest()
def secret(password,salt): return hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600000)
def identifier(s): return isinstance(s,str) and re.fullmatch('[a-zA-Z0-9_-]{1,120}',s)
def date(s):
    try: return isinstance(s,str) and len(s)==10 and datetime.date.fromisoformat(s).isoformat()==s
    except ValueError: return False

def number(x,lo,hi): return type(x) is int and lo<=x<=hi
class Error(Exception):
    def __init__(self,status,message): self.status,self.message=status,message

def require(ok,msg='字段不完整或格式不正确',status=422):
    if not ok: raise Error(status,msg)

@contextlib.contextmanager
def db():
    conn=sqlite3.connect(DATA/'prepos.sqlite',timeout=20)
    conn.row_factory=sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    try:
        with conn: yield conn
    finally: conn.close()

def init():
    os.umask(0o077)
    for p in [DATA,DATA/'audio',DATA/'pending',DATA/'backups']: p.mkdir(parents=True,exist_ok=True)
    with db() as conn:
        for f in sorted((ROOT/'migrations').glob('*.sql')):
            if int(f.name.split('_')[0])>conn.execute('PRAGMA user_version').fetchone()[0]: conn.executescript(f.read_text())

def backup(force=False):
    d=datetime.date.today().isoformat(); folder=DATA/'backups'
    daily=folder/(d+'.sqlite'); full=folder/(d[:7]+'.zip')
    if not force and daily.exists() and full.exists(): return
    with LOCK, db() as conn:
        if not conn.execute('SELECT 1 FROM owner').fetchone(): return
        if force or not daily.exists():
            tmp=daily.with_suffix('.tmp')
            with contextlib.closing(sqlite3.connect(tmp)) as out:
                conn.backup(out); out.execute('DELETE FROM sessions');out.commit()
            tmp.replace(daily)
        if force or not full.exists():
            tmp=full.with_suffix('.part')
            with zipfile.ZipFile(tmp,'w',zipfile.ZIP_DEFLATED) as z:
                z.write(daily,'prepos.sqlite')
                z.writestr('records.json',encode([{'kind':r['kind'],'data':json.loads(r['data'])} for r in conn.execute('SELECT kind,data FROM records')]))
                for f in (DATA/'audio').glob('*/*'):
                    if f.is_file(): z.write(f,str(f.relative_to(DATA)))
            tmp.replace(full)
        for file in sorted(folder.glob('????-??-??.sqlite'))[:-15]: file.unlink()
        for file in sorted(folder.glob('????-??.zip'))[:-3]: file.unlink()

def scheduler():
    while True:
        try: backup()
        except Exception as e: print('backup',type(e).__name__,file=sys.stderr)
        BACKUP_DUE.wait(3600)
        BACKUP_DUE.clear()

def validate(kind,v):
    require(kind in KINDS and isinstance(v,dict) and identifier(v.get('id')))
    def filled(*args): return all(isinstance(v.get(f),str) and bool(v[f].strip()) for f in args)
    require(not any(field in v for field in ['__proto__','prototype','constructor']))
    require(number(v.get('updated'),1,10**15) and number(v.get('created'),1,10**15))
    if v.get('deleted'):
        require(kind in {'tasks','drafts','resources','mistakes','exercises'},'此记录永久只读',409);return
    if kind in {'tasks','scores','mistakes','speaking','versions','uses'}: require(date(v.get('date')))
    if kind in {'speaking','versions','drafts'}:
        require(v.get('source') in {'ai','self','official_free_ref','official_paid_ref','third_party_ref'} and filled('prompt'))
        if v['source'].endswith('_ref'): require(len(v['prompt'])<=240 and '\n' not in v['prompt'],'外部材料仅保留定位引用')
        if kind!='speaking': require(v.get('type') in {'email','survey'} and isinstance(v.get('text'),str))
    if kind=='drafts': require(date(v.get('date')) and number(v.get('limit'),1,86400) and number(v.get('started'),0,10**15))
    if kind=='versions': require(identifier(v.get('attempt')) and number(v.get('number'),0,1000000) and filled('text'))
    elif kind=='speaking': require(number(v.get('type'),1,8) and number(v.get('seconds'),0,3600) and filled('mime'))
    elif kind=='ratings': require(len(v.get('stars',[]))==4 and all(number(x,1,5) for x in v['stars']))
    elif kind=='feedback': require(identifier(v.get('version')) and v.get('source') in {'self','teacher','ai'} and v.get('dimension') in DIMS and filled('text'))
    elif kind=='scores':
        t=v.get('type'); values=v.get('values'); unit=v.get('unit')
        require(t in {'practice','mock','official'} and unit in {'percent','level'} and isinstance(values,dict) and 0<len(values)<=4 and set(values)<=SKILLS)
        require(all(number(x,1,12) if unit=='level' else type(x) in (int,float) and 0<=x<=100 for x in values.values()))
        if t=='official': require(unit=='level' and len(values)==4 and v.get('manual') is True,'请手动录入正式考试四科等级')
        if t=='mock': require(filled('source'),'请填写模考材料来源')
    elif kind=='tasks': require(filled('title') and v.get('skill') in SKILLS|{'mock','review'} and number(v.get('minutes'),1,1440) and v.get('status') in {'todo','done','skipped'} and date(v.get('original')))
    elif kind=='mistakes': require(filled('question','source','answer','correct','reason') and v.get('skill') in {'reading','listening'} and (date(v.get('next')) or v.get('mastered')) and number(v.get('stage'),0,5))
    elif kind=='targets':
        require(filled('source') and date(v.get('checked')) and date(v.get('effective')))
        for stage in ['proficient','superior']: require(all(number(v.get(stage,{}).get(s),1,12) for s in SKILLS))
    elif kind=='profile':
        require(v['id']=='profile' and filled('name','timezone') and date(v.get('exam')) and date(v.get('start')) and v.get('stage') in {'proficient','superior'})
        require(number(v['minutes'],120,4800) and number(v['baseWeight'],0,25))
        require(all(number(v['writing'][t],1,120) for t in ('email','survey')))
        require(all(len(t)>=4 and number(t[2],1,300) and number(t[3],1,300) for t in v['speaking']))
        require(len(v['speaking'])==8 and len(v['intervals'])==5 and all(number(x,1,365) for x in v['intervals']))
    elif kind=='exercises':
        require(v.get('source') in ('self','ai') and filled('title','material') and v.get('skill') in SKILLS)
        require(len(v['title'])<=120 and len(v['material'])<=12000 and isinstance(v.get('questions'),list))
        questions=v['questions']
        if v['skill']=='speaking':require(number(v.get('type'),1,8) and not questions)
        elif v['skill']=='writing':require(v.get('type') in ('email','survey') and not questions)
        else:
            require(filled('type') and len(v['type'])<=60 and 1<=len(questions)<=50)
            for q in questions:
                require(isinstance(q,dict) and isinstance(q.get('prompt'),str) and q['prompt'].strip() and len(q['prompt'])<=500)
                opts=q.get('options')
                require(isinstance(opts,list) and len(opts)==4 and all(isinstance(o,str) and o.strip() and len(o)<=300 for o in opts))
                require(len(set(o.strip().lower() for o in opts))==4 and q.get('answer') in ('A','B','C','D'))
                require(isinstance(q.get('explanation'),str) and len(q['explanation'])<=1500)
    elif kind=='resources':
        require(filled('name','url') and urllib.parse.urlparse(v['url']).scheme in {'http','https'} and v.get('origin') in {'官方','个人添加'} and v.get('cost') in {'免费','付费'} and bool(v.get('skills')) and set(v['skills'])<=SKILLS)
        require(set(v)<={'id','name','url','origin','cost','skills','created','updated','deleted','_fields'},'资源库只保存链接和分类')
    elif kind=='uses': require(identifier(v.get('resource')))
    elif kind=='reviews': require(date(v.get('week')))
    elif kind=='reasons': require(v.get('skill') in {'listening','reading'} and filled('label'))

def get(c,user,k,i):
    return c.execute('SELECT * FROM records WHERE user_id=? AND kind=? AND id=?',(user,k,i)).fetchone()

def save(c,user,client,k,v,base=0):
    validate(k,v); i=v['id']; old=get(c,user,k,i)
    data=json.loads(old['data']) if old else None
    if data==v: return old['rev'],data
    # Retried concurrent revisions can already have a server-assigned sequence number.
    if old and k=='versions' and v['number']>0 and {**v,'number':data['number']}==data and data['number']>0:
        return old['rev'],data
    if k=='versions':
        row=c.execute("SELECT * FROM records WHERE user_id=? AND kind='versions' AND json_extract(data,'$.attempt')=? AND json_extract(data,'$.number')=?",(user,v['attempt'],v['number'])).fetchone()
        if row and row['id']!=i:
            if v['number']==0: raise Error(409,'原稿已提交，不能覆盖')
            v['number']=c.execute("SELECT max(json_extract(data,'$.number'))+1 FROM records WHERE user_id=? AND kind='versions' AND json_extract(data,'$.attempt')=?",(user,v['attempt'])).fetchone()[0]
        if v['number']>0: require(c.execute("SELECT 1 FROM records WHERE user_id=? AND kind='versions' AND json_extract(data,'$.attempt')=? AND json_extract(data,'$.number')=0",(user,v['attempt'])).fetchone(),'原稿尚未同步',409)
    if k=='speaking':
        obj=c.execute('SELECT * FROM objects WHERE user_id=? AND id=?',(user,i)).fetchone()
        require(obj and obj['mime']==v['mime'] and obj['bytes']==v['bytes'],'录音尚未确认',409)
        if v.get('sha256'):
            require(hashlib.sha256((DATA/'audio'/user/i).read_bytes()).hexdigest()==v['sha256'],'录音校验失败',409)
    if k=='drafts' and not v.get('deleted'):
        submitted=c.execute("SELECT 1 FROM records WHERE user_id=? AND kind='versions' AND json_extract(data,'$.attempt')=? AND json_extract(data,'$.number')=0",(user,i)).fetchone()
        if submitted:
            preserve(c,user,client,v)
            v={**v,'deleted':True,'text':''}
    if old:
        require(k not in IMMUTABLE,'原始记录永久只读',409)
        if k in {'mistakes','ratings'}:
            clocks={**data.get('_fields',{})}
            merged={**data}
            for name,val in v.items():
                if name=='_fields': continue
                stamp=v.get('_fields',{}).get(name,v['updated'])
                if stamp>=clocks.get(name,0): merged[name]=val;clocks[name]=stamp
            v={**merged,'_fields':clocks,'updated':max(v['updated'],data['updated'])};validate(k,v)
        else:
            incoming=v['updated']>=old['updated_at'] or (k=='drafts' and v.get('deleted'))
            if k=='drafts' and old['client_id']!=client and old['rev']>base and data.get('text')!=v.get('text'):
                preserve(c,user,client,data if incoming else v)
            if not incoming: return old['rev'],data
        c.execute('DELETE FROM records WHERE rev=?',(old['rev'],))
    cur=c.execute('INSERT INTO records(user_id,kind,id,client_id,updated_at,deleted_at,data) VALUES(?,?,?,?,?,?,?)',(user,k,i,client,v['updated'],v['updated'] if v.get('deleted') else None,encode(v)))
    return cur.lastrowid,v

def preserve(c,user,client,v):
    if not v.get('text'): return
    copy={**v,'id':'copy-'+sha(v['id']+v['text']),'original':v['id']}
    if not get(c,user,'recovery',copy['id']):
        save(c,user,client,'recovery',copy); print('draft_conflict',v['id'],file=sys.stderr)

def signed(user,i,op,n=0):
    expiry=now()+300
    path=f'/private/{i}/{op}/{n}'
    sig=hmac.new(SIGN,f'{user}:{path}:{expiry}'.encode(),hashlib.sha256).hexdigest()
    return f'{path}?expires={expiry}&sig={sig}'

def private(c,user,method,path,query,body):
    _,_,i,op,n=path.split('/'); expiry=int(query.get('expires','0'))
    sig=hmac.new(SIGN,f'{user}:{path}:{expiry}'.encode(),hashlib.sha256).hexdigest()
    require(identifier(i) and expiry>=now() and hmac.compare_digest(sig,query.get('sig','')),'链接已过期',403)
    if method=='GET' and op in {'download','playback'}:
        obj=c.execute('SELECT * FROM objects WHERE user_id=? AND id=?',(user,i)).fetchone()
        require(obj,'录音不存在',404)
        audio_path=DATA/'audio'/user/i
        if op=='playback':
            require(shutil.which('ffmpeg'),'服务器未配置音频兼容播放',415)
            try:
                process=subprocess.run(['ffmpeg','-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',str(audio_path),'-vn','-ac','1','-ar','16000','-t','300','-f','wav','pipe:1'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=20,check=True)
            except (subprocess.SubprocessError,OSError):raise Error(415,'此录音暂时无法转为兼容格式')
            return process.stdout,'audio/wav'
        return audio_path.read_bytes(),obj['mime']
    require(method=='PUT' and op=='part' and 0<len(body)<=CHUNK and n.isdigit())
    folder=DATA/'pending'/user/i; folder.mkdir(parents=True,exist_ok=True)
    (folder/n).write_bytes(body);return {'received':int(n)}

def audio(c,user,i,op,v):
    require(identifier(i));row=c.execute('SELECT * FROM objects WHERE user_id=? AND id=?',(user,i)).fetchone()
    if row:
        if op in {'download','playback'}: return {'url':signed(user,i,op)}
        require(row['bytes']==v['bytes'] and row['mime']==v['mime'],'不能替换原录音',409)
        if v.get('hash'):
            require(hashlib.sha256((DATA/'audio'/user/i).read_bytes()).hexdigest()==v['hash'],'不能替换原录音',409)
        return {'ready':True}
    require(op in {'upload','complete'},'录音未上传',404)
    require(number(v['bytes'],1,32*1024*1024) and v['mime'].split(';')[0] in {'audio/mp4','audio/webm','audio/ogg','audio/wav'} and not re.search(r'[\r\n]',v['mime']))
    count=(v['bytes']+CHUNK-1)//CHUNK; tmp=DATA/'pending'/user/i
    if op=='upload': return {'chunk':CHUNK,'urls':[signed(user,i,'part',j) for j in range(count)]}
    require(op=='complete' and all((tmp/str(j)).is_file() for j in range(count)),'分片不完整',409)
    dst=DATA/'audio'/user/i;dst.parent.mkdir(parents=True,exist_ok=True)
    staging=tmp/'assembled'
    with staging.open('wb') as out:
        for j in range(count): out.write((tmp/str(j)).read_bytes())
    require(staging.stat().st_size==v['bytes'] and hashlib.sha256(staging.read_bytes()).hexdigest()==v['hash'],'录音完整性校验失败',409)
    staging.replace(dst);c.execute('INSERT INTO objects VALUES(?,?,?,?)',(user,i,v['mime'],v['bytes']));shutil.rmtree(tmp)
    return {'ready':True}

def api(c,method,path,query,raw,token,cookies):
    if path.startswith('/private/'): body={}
    else: body=json.loads(raw or b'{}')
    if path in ['/api/register','/api/login'] and method=='POST':
        email=body['email'].strip().lower();password=body['password']
        require(re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',email) and 10<=len(password)<=512,'请填写邮箱和至少 10 位密码')
        if path=='/api/register':
            allowed=os.getenv('PREPOS_EMAIL','').strip().lower()
            require(not allowed or allowed==email,'请使用服务器配置的账号邮箱',403)
            require(not c.execute('SELECT 1 FROM owner').fetchone(),'此服务器已有个人账号，请登录',409)
            salt=secrets.token_bytes(16)
            c.execute('INSERT INTO owner(id,email,salt,digest) VALUES(?,?,?,?)',(uuid.uuid4().hex,email,salt,secret(password,salt)))
        owner=c.execute('SELECT * FROM owner WHERE email=?',(email,)).fetchone()
        require(owner and hmac.compare_digest(secret(password,owner['salt']),owner['digest']),'邮箱或密码不正确',401)
        sid=secrets.token_urlsafe(32);cookies.append(sid)
        c.execute('DELETE FROM sessions WHERE expires<=?',(now(),))
        c.execute('INSERT INTO sessions VALUES(?,?,?)',(sha(sid),owner['id'],now()+30*DAY))
        return {'email':email,'id':owner['id']}
    owner=c.execute('SELECT * FROM owner JOIN sessions ON owner.id=sessions.user_id WHERE token_hash=? AND expires>?',(sha(token),now())).fetchone()
    require(owner,'请登录个人账号',401); user=owner['id']
    if path=='/api/session': return {'email':owner['email'],'id':user}
    if path=='/api/logout' and method=='POST':
        c.execute('DELETE FROM sessions WHERE token_hash=?',(sha(token),));cookies.append('');return {'ok':True}
    if path=='/api/account' and method=='DELETE':
        require(hmac.compare_digest(secret(body['password'],owner['salt']),owner['digest']),'密码不正确',403)
        c.execute('DELETE FROM owner WHERE id=?',(user,))
        for folder in (DATA/'pending'/user,DATA/'audio'/user,DATA/'backups'):
            if folder.exists(): shutil.rmtree(folder)
        (DATA/'backups').mkdir();cookies.append('');return {'ok':True}
    if path.startswith('/private/'):return private(c,user,method,path,query,raw)
    if path.startswith('/api/audio/') and method=='POST':
        _,_,_,i,op=path.split('/');return audio(c,user,i,op,body)
    if path=='/api/sync/push' and method=='POST':
        require(body.get('owner')==user,'登录账号与本机资料不匹配',403)
        client=body['client'];require(identifier(client) and 0<len(body['changes'])<=100)
        result=[]
        for change in body['changes']:
            k=change['kind'];v=change['data'];rev,value=save(c,user,client,k,v,change.get('base',0))
            result.append({'kind':k,'data':value,'rev':rev})
        return {'items':result}
    if path=='/api/sync/pull' and method=='GET':
        rows=c.execute('SELECT kind,data,rev FROM records WHERE user_id=? AND rev>? ORDER BY rev LIMIT 250',(user,int(query.get('since',0))))
        return {'owner':user,'items':[{'kind':r['kind'],'data':json.loads(r['data']),'rev':r['rev']} for r in rows]}
    resource=resource_api(c,user,method,path,query,body,save=save,audio=audio,require=require,date=date,errors=Error)
    if resource is not None: return resource
    if method in {'PUT','DELETE','PATCH'} and (path.startswith(('/api/writing/','/api/versions/','/api/scores/','/api/speaking/'))): raise Error(409,'原始记录永久只读')
    if path=='/api/export' and method=='GET':return {k:[json.loads(r[0]) for r in c.execute('SELECT data FROM records WHERE user_id=? AND kind=? AND deleted_at IS NULL',(user,k))] for k in KINDS}
    if path.startswith('/api/') and path[5:] in KINDS:
        k=path[5:]
        if method=='GET':return [json.loads(r[0]) for r in c.execute('SELECT data FROM records WHERE user_id=? AND kind=? AND deleted_at IS NULL',(user,k))]
        if method=='POST':
            rev,v=save(c,user,'manual',k,body)
            return {'rev':rev,'data':v}
        if k in IMMUTABLE: raise Error(409,'记录永久只读')
    raise Error(404,'找不到请求的资源')

def static(path):
    name=path.lstrip('/') or 'index.html'
    require(name in {'index.html','styles.css','app.js','icon.svg','sw.js','manifest.webmanifest','ui.css'} or re.fullmatch(r'(src/[\w-]+\.js|assets/[\w-]+\.(svg|png|woff2))',name),'文件不存在',404)
    f=ROOT/name; require(f.is_file(),'文件不存在',404)
    return f.read_bytes(),('application/javascript' if name.endswith('.js') else mimetypes.guess_type(name)[0] or 'application/octet-stream')

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def dispatch(self):
        cookies=[]; status=200
        try:
            url=urllib.parse.urlsplit(self.path); path=url.path;host=self.headers.get('Host','')
            secure=isinstance(self.connection,ssl.SSLSocket) or bool(os.getenv('PREPOS_ORIGIN'))
            if os.getenv('PREPOS_ORIGIN'): require(urllib.parse.urlsplit(os.environ['PREPOS_ORIGIN']).netloc==host,'主机名不匹配',403)
            elif not secure: require(host.split(':')[0] in ('localhost','127.0.0.1'),'仅支持本机访问',403)
            if self.command!='GET':
                origin=self.headers.get('Origin')
                if origin: require(origin==('https://' if secure else 'http://')+host,'来源不允许',403)
                require(self.headers.get_content_type() in ('application/json','application/octet-stream'),'请使用 JSON 或音频分片')
            if path.startswith(('/api/','/private/')):
                size=int(self.headers.get('Content-Length',0)); require(0<=size<=4*1024*1024)
                raw=self.rfile.read(size);cookie=http.cookies.SimpleCookie(self.headers.get('Cookie',''))
                token=cookie['prepos'].value if 'prepos' in cookie else ''
                with LOCK, db() as c:
                    result=api(c,self.command,path,dict(urllib.parse.parse_qsl(url.query)),raw,token,cookies)
                if self.command=='POST' and path=='/api/sync/push':
                    BACKUP_DUE.set()
            else:
                require(self.command=='GET','无此操作',405);result=static(path)
        except Error as e: status=e.status; result={'error':e.message}
        except (ValueError,TypeError,KeyError,AttributeError,IndexError):status=422;result={'error':'格式错误，请检查输入'}
        except sqlite3.IntegrityError: status=409;result={'error':'数据冲突，原始记录不可修改'}
        except Exception as e: status=500; result={'error':'服务暂时不可用'};print('request_failed',type(e).__name__,file=sys.stderr)
        if isinstance(result,tuple): content,mime=result
        else: content,mime=encode(result).encode(),'application/json'
        self.send_response(status)
        if status==200:
            for t in cookies: self.send_header('Set-Cookie',f'prepos={t}; HttpOnly; SameSite=Strict; Path=/; Max-Age={30*DAY if t else 0}'+('; Secure' if secure else ''))
        self.send_header('Content-Type',mime+('; charset=utf-8' if mime.startswith('text/') else ''))
        self.send_header('Content-Length',str(len(content)))
        self.send_header('Cache-Control','no-store' if self.path.startswith(('/api/','/private/')) else 'no-cache')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.end_headers();self.wfile.write(content)
    do_GET=do_POST=do_PUT=do_DELETE=do_PATCH=dispatch

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--host',default='127.0.0.1');parser.add_argument('--port',type=int,default=8791)
    parser.add_argument('--cert');parser.add_argument('--key');parser.add_argument('--backup',action='store_true');parser.add_argument('--open',action='store_true')
    a=parser.parse_args();init()
    if a.backup: backup(True);return
    if a.host not in ('127.0.0.1','localhost') and not (a.cert and a.key): parser.error('非本机访问需要 --cert 和 --key')
    if (a.cert or os.getenv('PREPOS_ORIGIN')) and not os.getenv('PREPOS_EMAIL'):
        with db() as c:
            if not c.execute('SELECT 1 FROM owner').fetchone():
                parser.error('首次开放远程服务前，请在本机创建账号或通过 PREPOS_EMAIL 指定账号邮箱')
    server=ThreadingHTTPServer((a.host,a.port),Handler)
    if a.cert:
        ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(a.cert,a.key)
        server.socket=ctx.wrap_socket(server.socket,server_side=True)
    threading.Thread(target=scheduler,daemon=True).start()
    url=f'{"https" if a.cert else "http"}://{a.host}:{a.port}/'
    print('PrepOS ·',url,flush=True)
    if a.open:
        import webbrowser
        webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
if __name__=='__main__':main()
