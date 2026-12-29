import os,sys,threading,time,webbrowser,urllib.request
from pathlib import Path
root=Path(__file__).resolve().parent
os.environ['PT_DATA']=str(Path(os.environ['LOCALAPPDATA'])/'Padutha Theyaga')
os.environ['PYTHONUTF8']='1'
sys.path.insert(0,str(root/'Studio'))
from server import app,PORT,uvicorn
def launch():
    url=f'http://127.0.0.1:{PORT}'
    for _ in range(60):
        try:
            with urllib.request.urlopen(url+'/api/health',timeout=1) as r:
                if b'Padutha Theyaga' in r.read():
                    webbrowser.open(url)
                    return
        except OSError:time.sleep(.3)
if __name__=='__main__':
    threading.Thread(target=launch,daemon=True).start()
    uvicorn.run(app,host='127.0.0.1',port=PORT,proxy_headers=False)
