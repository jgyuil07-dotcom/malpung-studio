"""Loopback desktop host with a separate, opt-in OpenAI endpoint."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import os,sys,threading,json,traceback,time,webbrowser,secrets,subprocess,urllib.request
from pathlib import Path
import cloud
if '--test' in sys.argv:
    import tempfile
    testdir=tempfile.TemporaryDirectory(prefix='malpung-test-')
    cloud.HOME=Path(testdir.name)
from concurrent.futures import ThreadPoolExecutor
APP_VERSION='Malpung-OSS-1.0'
root=Path(__file__).resolve().parent
os.chdir(root)
jobs={}
submit_lock=threading.Lock()
pool=ThreadPoolExecutor(max_workers=1)
now=time.monotonic
last_seen=now()
stop=threading.Event()

def work(job,payload):
    def report(pct,label):
        job.update(percent=pct,message=label)
    try:
        if 'ticket' in payload:
            result=cloud.run(payload,report,lambda:job['cancel'])
        else:
            report(2,'PC에서 모델 준비 중')
            import engine
            if not any(k in payload for k in ('manual', 'refit', 'warp', 'retouch')):
                from fetch_models import require_models
                require_models(payload)
            result=engine.analyze(payload,report,lambda:job['cancel'])
        if not job['cancel']: job.update(result=result,percent=100,message='완료')
    except Exception as e:
        if 'ticket' in payload and not isinstance(e,cloud.UserError):
            job.update(error='외부 처리에 실패했습니다. 설정 및 사용량을 확인하세요.')
        else:
            job.update(error=str(e)[:320] or type(e).__name__)
    finally:
        job['finished']=now()

assets={'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),'/style.css':('style.css','text/css'),'/demo.js':('demo.js','text/javascript'),'/zip.js':('zip.js','text/javascript')}
for extra in ('retouch.js','desk.js','design.js','tools.js','layers.js','desk.css'):
    assets['/'+extra]=(extra,'text/css' if extra.endswith('.css') else 'text/javascript')
assets.update({'/fit.js':('fit.js','text/javascript'),'/studio.js':('studio.js','text/javascript'),'/studio.css':('studio.css','text/css')})
routes={'/cloud/status':lambda data:cloud.status(),'/cloud/key':cloud.set_key,
        '/cloud/quote':cloud.quote,'/cloud/release':cloud.release,'/cloud/budget':cloud.budget}
class LocalServer(ThreadingHTTPServer):
    request_queue_size=32
    # Windows SO_REUSEADDR permits a second live listener on the same address.
    allow_reuse_address=False

class API(BaseHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    timeout=35
    def log_message(self,*a): pass
    def send(self,data,code=200,mime='application/json'):
        if not isinstance(data,bytes): data=json.dumps(data,ensure_ascii=False).encode()
        if code>=400:self.close_connection=True
        self.send_response(code)
        if self.close_connection:self.send_header('Connection','close')
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        try: self.wfile.write(data)
        except (BrokenPipeError,ConnectionResetError): pass
    def valid(self):
        return self.headers.get('Host')==self.server.host
    def do_GET(self):
        if not self.valid(): return self.send({},403)
        if self.path=='/status':return self.send({'app':APP_VERSION,'layout':1})
        if self.path not in assets:return self.send({},404)
        name,mime=assets[self.path]
        self.send((root/'web'/name).read_bytes(),200,mime)
    def do_POST(self):
        global last_seen
        if not self.valid() or self.headers.get('Origin')!='http://'+self.server.host or self.headers.get('X-Malpung')!='local':
            return self.send({},403)
        last_seen=now()
        try:
            n=int(self.headers['Content-Length'])
            if not 0<=n<=90*1024**2: return self.send({'error':'이미지가 너무 큽니다.'},413)
            data=json.loads(self.rfile.read(n))
            if self.path=='/ping':return self.send({'ok':True})
            if self.path in routes:
                try:
                    return self.send(routes[self.path](data))
                except (ValueError,cloud.UserError) as ex:
                    return self.send({'error':str(ex)[:205] if isinstance(ex,cloud.UserError) or self.path=='/cloud/quote' else '값을 확인하세요.'},400)
                except Exception:
                    return self.send({'error':'로컬 설정을 처리하지 못했습니다. 저장 위치와 Windows 권한을 확인하세요.'},400)
            if self.path=='/run':
                uid=data.pop('requestId',None) or secrets.token_hex(16)
                if not isinstance(uid,str) or len(uid)!=32 or any(c not in '0123456789abcdef' for c in uid):
                    return self.send({'error':'작업 번호가 올바르지 않습니다.'},400)
                # A retry following a lost acknowledgment attaches to the same job.
                with submit_lock:
                    if uid not in jobs:
                        if len(jobs)>=5:return self.send({'error':'처리 대기 중인 작업이 많습니다. 잠시 후 다시 시도하세요.'},429)
                        jobs[uid]=job={'percent':0,'message':'대기 중','cancel':False}
                        pool.submit(work,job,data)
                return self.send({'id':uid})
            key=data.get('id')
            job=jobs.get(key)
            if not job:return self.send({'error':'작업이 만료되었습니다.'},404)
            if self.path=='/poll':
                # A dropped response can be fetched again without rerunning a paid operation.
                return self.send(job.copy())
            if self.path=='/received':
                if 'result' in job or 'error' in job:jobs.pop(key,None)
                return self.send({'ok':True})
            if self.path=='/stop':
                job['cancel']=True
                jobs.pop(key,None)
                return self.send({'ok':True})
            self.send({},404)
        except Exception as e:
            self.send({'error':str(e)[:160]},400)

def open_ui(url):
    for base in ['PROGRAMFILES','PROGRAMFILES(X86)','LOCALAPPDATA']:
        path=Path(os.environ.get(base,''))/'Google/Chrome/Application/chrome.exe'
        if path.is_file():
            subprocess.Popen([str(path),'--app='+url,'--window-size=1480,920'],close_fds=True)
            return
    webbrowser.open(url)

if __name__=='__main__':
    test='--test' in sys.argv
    for port in ([0] if test else range(18758,18769)):
        try:
            server=LocalServer(('127.0.0.1',port),API)
            break
        except OSError:
            url=f'http://127.0.0.1:{port}'
            try:
                with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(url+'/status',timeout=.5) as r:
                    status=json.loads(r.read(256))
                    if status.get('app')==APP_VERSION and status.get('layout')==1:
                        open_ui(url+'/')
                        sys.exit(0)
            except Exception: pass
    else: raise RuntimeError('사용할 수 있는 로컬 포트가 없습니다.')
    server.host='127.0.0.1:'+str(server.server_port)
    url='http://'+server.host+'/'
    print(url,flush=True)
    if not test: open_ui(url)
    server.timeout=1
    try:
        while now()-last_seen<180 or any('finished' not in j for j in jobs.copy().values()):
            server.handle_request()
            cloud.expire()
            for k,v in jobs.copy().items():
                if now()-v.get('finished',now())>120: jobs.pop(k,None)
    except KeyboardInterrupt: pass
    finally:
        server.server_close()
        pool.shutdown(wait=False,cancel_futures=True)
