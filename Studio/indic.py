"""Isolated IndicF5 worker for the local Mac installation."""
from pathlib import Path
import sys,os,json
from huggingface_hub import snapshot_download,hf_hub_download,get_token
repo='ai4bharat/IndicF5'
revision='fb652a96e508091045890dae5bb99fe511facbcf'
ready=Path(os.environ['PT_DATA'])/'models'/'indic-ready.json'
if sys.argv[1]=='install':
    token=sys.stdin.read().strip() if not sys.stdin.isatty() else ''
    token=token or get_token()
    if not token:sys.exit(23)
    os.environ['HF_TOKEN']=token
    # The upstream loader requests its vocabulary from the default branch.
    hf_hub_download(repo,'checkpoints/vocab.txt',token=token)
    for file in ('config.yaml','pytorch_model.bin'):
        hf_hub_download('charactr/vocos-mel-24khz',file)
    root=snapshot_download(repo,token=token,revision=revision,allow_patterns=['config.json','model.py','model.safetensors','checkpoints/vocab.txt'])
    import hashlib
    with (Path(root)/'model.safetensors').open('rb') as stream:
        check=hashlib.sha256()
        for chunk in iter(lambda:stream.read(1048576),b''):check.update(chunk)
        if check.hexdigest()!='ba7f3671180fb7784e24bd1dafc96e729a38ce02e7f6d3877cdef32525a1865c':sys.exit(24)
    from transformers import AutoModel
    AutoModel.from_pretrained(repo,revision=revision,code_revision=revision,trust_remote_code=True)
    ready.parent.mkdir(parents=True,exist_ok=True)
    ready.write_text(json.dumps({'path':root,'revision':revision}))
else:
    from transformers import AutoModel
    import numpy as np,soundfile as sf
    folder=Path(sys.argv[1])
    cfg=json.loads((folder/'params.json').read_text())
    model=AutoModel.from_pretrained(repo,revision=revision,code_revision=revision,local_files_only=True,trust_remote_code=True)
    audio=np.asarray(model(cfg['text'],ref_audio_path=str(folder/'voice.wav'),ref_text=cfg['transcript'])).reshape(-1)
    if audio.dtype==np.int16:audio=audio.astype('float32')/32768.
    if not len(audio) or not np.isfinite(audio).all():raise ValueError('Invalid IndicF5 output')
    sf.write(folder/'indic.wav',audio,24000)
