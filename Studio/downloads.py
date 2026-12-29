"""Download only the public files listed in the bundled, pinned manifest."""
import os,json,hashlib,threading,subprocess,shutil
from paths import APP,MODELS,DATA,health
from fastapi import APIRouter,HTTPException
from typing import Literal
router=APIRouter()
files=json.loads((APP/'models.json').read_text())
guard=threading.Lock()
state={'active':'','error':''}
def group(kind):
    for k,f in files.items():
        if kind=='all' or (kind=='speech' and k.startswith(('speech/','whisper/'))) or (kind=='cover' and not k.startswith('speech/')):
            yield k,f
def todo(kind):
    return [(k,f) for k,f in group(kind) if not (MODELS/k).is_file() or (MODELS/k).stat().st_size!=f['size']]
@router.get('/api/models')
def report():
    result=dict(state)
    for kind in ['all','cover','speech']:
        missing=todo(kind)
        remain=sum(f['size'] for _,f in missing)
        for k,f in missing:
            p=MODELS/(k+'.part')
            if p.exists():remain-=min(f['size'],p.stat().st_size)
        result[kind]=dict(remaining=max(0,remain),ready=not missing,total=sum(f['size'] for k,f in group(kind)))
    return result
def transfer(kind):
    try:
        for k,f in todo(kind):
            path=MODELS/k
            path.parent.mkdir(parents=True,exist_ok=True)
            tmp=MODELS/(k+'.part')
            state['current']=k
            if not tmp.exists() or tmp.stat().st_size<f['size']:
                subprocess.run([shutil.which('curl.exe') if os.name=='nt' else '/usr/bin/curl','-q','--proto','=https','-fsSL','--retry','4','--connect-timeout','30','--speed-limit','1000','--speed-time','90','-C','-','-o',str(tmp),f['url']],check=True)
            with tmp.open('rb') as handle:good=hashlib.file_digest(handle,'sha256').hexdigest()==f['sha256']
            if not good:
                tmp.unlink()
                raise ValueError()
            tmp.replace(path)
    except ValueError:state['error']='Verification failed. Download again to replace the incomplete file.'
    except Exception:state['error']='Download paused. Check your connection and disk space, then press Download to resume.'
    finally:state['active']=''
@router.post('/api/models/{kind}')
def install(kind:Literal['cover','speech','all']):
    with guard:
        if state['active']:raise HTTPException(409,'Another download is running.')
        if report()[kind]['remaining']+2_000_000_000>shutil.disk_usage(DATA).free:raise HTTPException(400,'Free more disk space and try again.')
        state.update(active=kind,error='')
        threading.Thread(target=transfer,args=(kind,),daemon=True).start()
        return report()
