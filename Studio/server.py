"""Single-user local studio. Uploaded audio never leaves loopback."""
import os,sys,subprocess,json,shutil,tempfile,time,threading,uuid,wave,re,contextlib
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, UploadFile, Form, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
import uvicorn
from paths import DATA,APP,RUNTIME,FFMPEG,health

os.umask(0o077)
PORT=int(os.getenv('PT_PORT','7938'))
for key in ['voices','library','scratch']:
    (DATA/key).mkdir(parents=True,exist_ok=True)
lock=threading.RLock()
jobs={}
procs={}

@contextlib.asynccontextmanager
async def lifetime(app):
    yield
    with lock:
        for p in procs.values():
            if p.poll() is None:p.terminate()

app=FastAPI(title='PaperMic',docs_url=None,redoc_url=None,openapi_url=None,lifespan=lifetime)
from downloads import router
app.include_router(router)
@app.middleware('http')
async def local(req:Request,call_next):
    host=req.headers.get('host','')
    if host not in (f'127.0.0.1:{PORT}',f'localhost:{PORT}') or req.headers.get('sec-fetch-site','same-origin') not in ('same-origin','none'):
        return JSONResponse({'detail':'Open the local app directly.'},403)
    if req.headers.get('origin',f'http://{host}')!=f'http://{host}' or (req.method not in ('GET','HEAD') and req.headers.get('x-papermic')!='studio'):
        return JSONResponse({'detail':'Only the local studio can change files.'},403)
    length=req.headers.get('content-length','0')
    if not length.isdigit() or int(length)>178*1024**2:
        return JSONResponse({'detail':'Choose a smaller audio file.'},413)
    r=await call_next(req)
    r.headers.update({'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",'Cache-Control':'no-store' if req.url.path.startswith(('/audio/','/api/')) else 'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})
    return r

def new_id():return uuid.uuid4().hex
def fail(msg,status=400):raise HTTPException(status,msg)
def valid(key):
    if not re.fullmatch(r'[0-9a-f]{32}',key):fail('Recording not found.',404)
    return key
def items(key):
    results=[]
    with lock:
        for item in (DATA/key).glob('*.json'):
            try:results.append(json.loads(item.read_text()))
            except (OSError,ValueError):continue
    return sorted(results,key=lambda v:v['created'],reverse=True)
def write_meta(base,info):
    staging=base.with_suffix('.tmp')
    staging.write_text(json.dumps(info,ensure_ascii=False))
    staging.replace(base.with_suffix('.json'))
def duration(p):
    with wave.open(str(p)) as f:return f.getnframes()/f.getframerate()
def pretty(s):return re.sub(r'[\x00-\x1f/:\\*?"<>|]+',' ',s).strip()[:65]
def working():
    return next((j.copy() for j in jobs.values() if j['status']=='running'),None)

@app.get('/api/health')
def check():return dict(health(),studio='PaperMic',pid=os.getpid())
@app.get('/api/state')
def state():
    with lock:return {'health':health(),'voices':items('voices'),'library':items('library'),'running':working()}

def decode(f:UploadFile|None, path:Path, sample=False):
    if not f:fail('Add a voice sample.' if sample else 'Choose a song or recording.')
    limit=24 if sample else 150
    if f.size and f.size>limit*1024**2:fail(f'File must be smaller than {limit} MB.')
    raw=path.with_suffix('.input')
    with raw.open('wb') as out:shutil.copyfileobj(f.file,out)
    maxdur=30 if sample else 900
    try:
        subprocess.run([FFMPEG,'-nostdin','-hide_banner','-v','error','-protocol_whitelist','file','-format_whitelist','wav,mp3,flac,ogg,mov,mp4,m4a,3gp,3g2,mj2,aiff,matroska,webm,aac,caf','-i',str(raw),'-t',str(maxdur+1),'-map','0:a:0','-vn','-sn','-dn','-ac','1' if sample else '2','-ar','44100','-c:a','pcm_s16le',str(path)],check=True,timeout=100,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        sec=duration(path)
    except (OSError,wave.Error,EOFError,subprocess.SubprocessError):
        fail('Could not decode audio. Try MP3, M4A, WAV or FLAC.')
    finally:raw.unlink(missing_ok=True)
    if sec<(3 if sample else 1) or sec>maxdur+.1:
        fail('Voice samples must be 3–30 seconds.' if sample else 'Choose a track between one second and 15 minutes.')
    if sample:
        import numpy as np
        with wave.open(str(path)) as wav:
            a=np.frombuffer(wav.readframes(wav.getnframes()),dtype='<i2').astype('f')/32768
        if np.sqrt(np.mean(a*a))<.001:fail('The voice sample is too quiet. Try recording closer to the microphone.')
    return sec

@app.post('/api/voices')
def save(sample:UploadFile,name:str=Form(...,max_length=60),transcript:str=Form('',max_length=600)):
    name=pretty(name)
    if not name:fail('Choose a name for the sample.')
    base=DATA/'voices'/new_id()
    with tempfile.TemporaryDirectory(dir=DATA/'scratch') as d:
        p=Path(d)/'voice.wav'
        info={'id':base.name,'name':name,'duration':decode(sample,p,True),'created':time.time(),'transcript':transcript.strip()}
        with lock:
            p.replace(base.with_suffix('.wav'))
            write_meta(base,info)
        return info

@app.api_route('/audio/{kind}/{key}.{fmt}',methods=['GET','HEAD'])
def audio(kind:Literal['voices','library'],key:str,fmt:Literal['wav','mp3']):
    p=DATA/kind/(valid(key)+'.'+fmt)
    if not p.is_file():fail('Recording not found.',404)
    return FileResponse(p,media_type='audio/wav' if fmt=='wav' else 'audio/mpeg')

@app.delete('/api/{kind}/{key}')
def remove(kind:Literal['voices','library','jobs'],key:str):
    valid(key)
    with lock:
        if kind=='jobs':
            if key in jobs and jobs[key]['status']=='running':
                jobs[key]['stopping']=True
                p=procs.get(key)
                if p and p.poll() is None:p.terminate()
        else:
            base=DATA/kind/key
            if not base.with_suffix('.json').is_file():fail('Recording not found.',404)
            for ext in ['.json','.wav','.mp3']:base.with_suffix(ext).unlink(missing_ok=True)
        return {'ok':True}

def run_job(key,d):
    j=jobs[key]
    try:
        with lock:
            if j.get('stopping'):raise InterruptedError
            p=subprocess.Popen([sys.executable,'-u',str(APP/'engine.py'),str(d)],cwd=APP,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,env={**os.environ,'PYTHONUNBUFFERED':'1','PYTORCH_ENABLE_MPS_FALLBACK':'1','HF_HUB_OFFLINE':'1','HF_HUB_DISABLE_TELEMETRY':'1','TOKENIZERS_PARALLELISM':'false','NUMBA_CACHE_DIR':str(DATA/'jit'),'PYTHONWARNINGS':'ignore','MPLCONFIGDIR':str(DATA/'mpl')})
            procs[key]=p
        error=None
        with (DATA/'last-engine.log').open('w') as log:
            for line in p.stdout:
                if line.startswith('PT:'):
                    v=json.loads(line[3:])
                    if 'error' in v:error=v['error']
                    else:
                        with lock:j.update(v)
                else:log.write(line)
        if p.wait()!=0:raise RuntimeError(error or 'The local model stopped. Try a shorter clip or use Quick quality. See Studio Data/last-engine.log for details.')
        with lock:
            if j.get('stopping'):raise InterruptedError
            info={k:j[k] for k in ('id','name','mode')}
            info.update(created=time.time(),duration=duration(d/'out.wav'))
            base=DATA/'library'/key
            for ext in ['.wav','.mp3']:(d/('out'+ext)).replace(base.with_suffix(ext))
            write_meta(base,info)
            j.update(status='done',progress=100,result=info)
    except Exception as exc:
        with lock:
            if j.get('stopping'):j.update(status='cancelled')
            else:j.update(status='failed',error=str(exc))
    finally:
        with lock:procs.pop(key,None)
        shutil.rmtree(d,ignore_errors=True)

@app.get('/api/jobs/{key}')
def job(key:str):
    with lock:
        if valid(key) not in jobs:fail('This session has ended. Check your library.',404)
        return jobs[key].copy()

@app.post('/api/jobs')
def start(mode:Literal['cover','tts','convert']=Form(...),voice:str=Form(''),sample:UploadFile|None=None,source:UploadFile|None=None,
          match:Literal["normal","close"]=Form("normal"),preview:float=Form(-1,ge=-1,le=900),language:Literal['te','ta','ml','en','auto']=Form('te'),quality:Literal['draft','standard','high']=Form('standard'),
          text:str=Form('',max_length=900),transcript:str=Form('',max_length=600),music:int=Form(0,ge=-30,le=6),level:int=Form(0,ge=-18,le=9),pitch:int=Form(0,ge=-12,le=12),speed:float=Form(1,ge=.75,le=1.3)):
    if not health()[mode]:fail('This model is not ready yet. Check Model status in the top bar.',503)
    if health()['free']<1.8:fail('Free at least 2 GB on this computer before starting.')
    if mode=='tts' and not text.strip():fail('Enter the words to speak.')
    if mode=='tts' and not transcript.strip():fail('IndicF5 requires the exact words from your recording.')
    key=new_id()
    d=Path(tempfile.mkdtemp(prefix='studio-',dir=DATA/'scratch'))
    try:
        if voice:
            with lock:
                f=DATA/'voices'/(valid(voice)+'.wav')
                if not f.exists():fail('Select a current voice profile.')
                shutil.copyfile(f,d/'voice.wav')
        else:decode(sample,d/'voice.wav',True)
        if mode!='tts':
            seconds=decode(source,d/'source.wav')
            if preview>=0 and seconds-preview<.95:fail('Move the preview marker earlier in the song.')
            name=(pretty(Path(source.filename or 'Recording').stem) or 'Recording')+(' · Cover' if mode=='cover' else ' · Voice')
        else:name=pretty(text[:46]) or 'Speech'
        if preview>=0 and mode!='tts':name+=' (preview)'
        params=dict(mode=mode,match=match,preview=preview,language=language,quality=quality,text=text.strip(),transcript=transcript.strip(),music=music,level=level,pitch=pitch,speed=speed)
        (d/'params.json').write_text(json.dumps(params))
        with lock:
            if working():fail('A recording is already in progress. Finish or cancel it first.',409)
            jobs[key]=dict(id=key,mode=mode,name=name,stage='Preparing audio',status='running',progress=1)
            threading.Thread(target=run_job,args=(key,d),daemon=True).start()
            return jobs[key].copy()
    except Exception:
        shutil.rmtree(d,ignore_errors=True)
        raise

app.mount('/',StaticFiles(directory=APP/'public',html=True),name='public')
if __name__=='__main__':
    if 'PT_PARENT' in os.environ:
        def watch_launcher():
            while os.getppid()==int(os.environ['PT_PARENT']):time.sleep(2)
            import signal
            os.kill(os.getpid(),signal.SIGTERM)
        threading.Thread(target=watch_launcher,daemon=True).start()
    uvicorn.run(app,host='127.0.0.1',port=PORT,access_log=False,proxy_headers=False)
