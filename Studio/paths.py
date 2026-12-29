from pathlib import Path
import os,shutil

APP=Path(__file__).resolve().parent
RUNTIME=APP if os.name=='nt' else APP/'.runtime'
DATA=Path(os.environ.get('PT_DATA',APP/'Studio Data')).resolve()
MODELS=DATA/'models'
TUNING='DiT_seed_v2_uvit_whisper_base_f0_44k_bigvgan_pruned_ft_ema_v2.pth'
FFMPEG=str(RUNTIME/'ffmpeg')
if os.name=='nt':
    import imageio_ffmpeg
    FFMPEG=imageio_ffmpeg.get_ffmpeg_exe()
ENGINE_FILES={
 'separator':['hdemucs_high_trained.pt'],
 'convert':['seed/'+TUNING, 'config.yml','pitch/rmvpe.pt','whisper/model.safetensors','whisper/config.json','whisper/preprocessor_config.json','style/campplus_cn_common.bin','vocoder/config.json','vocoder/bigvgan_generator.pt'],
}
INDIC=DATA/'indic-runtime/Scripts/python.exe' if os.name=='nt' else RUNTIME/'indic/bin/python'
def speech_ready():
    import json
    try:
        root=Path(json.loads((MODELS/'indic-ready.json').read_text())['path'])
        return INDIC.is_file() and all((root/file).is_file() for file in ('model.py','config.json','checkpoints/vocab.txt','model.safetensors'))
    except (OSError,ValueError,KeyError):return False
def health():
    info={k: all((MODELS/f).is_file() for f in files) and Path(FFMPEG).is_file() for k,files in ENGINE_FILES.items()}
    info['tts']=speech_ready()
    info['cover']=info['separator'] and info['convert']
    info['free']=round(shutil.disk_usage(DATA).free/1e9,1)
    return info
