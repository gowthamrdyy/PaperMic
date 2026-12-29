"""On-device inference worker. One worker per job keeps idle memory low."""
from pathlib import Path
import re,unicodedata,json,os,sys,gc,math,traceback,subprocess
from paths import MODELS as M,RUNTIME,TUNING,FFMPEG
sys.path.insert(0,str(RUNTIME/'thirdparty'))
os.environ.setdefault('HF_HUB_OFFLINE','1')
os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK','1')

def progress(n,label):
    print('PT:'+json.dumps(dict(progress=round(n,2),stage=label)),flush=True)

if __name__=='__main__':progress(3,'Starting the audio engine')
import numpy as np
import soundfile as sf
import torch
import torchaudio
import soxr

torch.set_num_threads(4)
DEVICE='mps' if torch.backends.mps.is_available() and not os.environ.get('PT_CPU') else 'cpu'
RATE=44100
class AudioProblem(Exception):pass

def release():
    gc.collect()
    if DEVICE=='mps':torch.mps.empty_cache()

def rms(x):
    return float(np.sqrt(np.mean(x*x)+1.e-12))

def norm(x):
    if not np.isfinite(x).all():raise AudioProblem('The engine produced invalid audio. Please try a different sample.')
    peak=float(np.abs(x).max())
    if peak<.0001:raise AudioProblem('No clear voice detected. Choose a section with audible vocals.')
    return x*min(.955/peak, .125/rms(x))

def slices(total,window,overlap):
    # Anchor each window to its absolute sample index. Never rescale the timeline.
    n=max(1,math.ceil((total-overlap)/(window-overlap)))
    for i in range(n):
        a=i*(window-overlap)
        b=min(a+window,total)
        yield i,n,a,b

def blend(dst,src,a,b,overlap):
    if a:
        fade=(.5-.5*np.cos(np.linspace(0,np.pi,overlap,dtype='f')))[:,None]
        dst[a:a+overlap]*=(1-fade)
        dst[a:a+overlap]+=src[:overlap]*fade
        dst[a+overlap:b]=src[overlap:b-a]
    else:dst[:b]=src[:b]

@torch.inference_mode()
def separate(audio):
    progress(7,'Loading HDemucs')
    model=torchaudio.models.hdemucs_high(sources=['drums','bass','other','vocals'])
    model.load_state_dict(torch.load(M/'hdemucs_high_trained.pt',map_location='cpu',weights_only=True))
    model.eval()
    # Hybrid Demucs uses complex STFT and LSTM operations that work reliably on CPU.
    result=np.zeros_like(audio)
    window=RATE*8
    overlap=RATE
    for i,n,a,b in slices(len(audio),window,overlap):
        progress(9+25*i/n,f'Separating vocals and music · {i+1} of {n}')
        x=torch.from_numpy(audio[a:b].T.copy())
        if len(x[0])<RATE*3:x=torch.nn.functional.pad(x,(0,RATE*3-len(x[0])))
        mono=x.mean(0)
        scale=mono.std().clamp(min=1e-5)
        mean=mono.mean()
        stems=model(((x-mean)/scale)[None])[0]
        vocal=(stems[-1]*scale).T.numpy()
        blend(result,vocal,a,b,overlap)
    return result

class VoiceConverter:
    def __init__(self,device):
        import yaml
        from modules.commons import build_model,recursive_munch
        from modules.campplus.DTDNN import CAMPPlus
        from modules.bigvgan.bigvgan import BigVGAN,load_hparams_from_json
        from modules.rmvpe import RMVPE
        from transformers import WhisperModel,WhisperFeatureExtractor
        self.device=device
        params=recursive_munch(yaml.safe_load((M/'config.yml').read_text())['model_params'])
        self.model=build_model(params)
        weights=torch.load(M/'seed'/TUNING,map_location='cpu',weights_only=True)['net']
        for k,model in self.model.items():
            checkpoint={key.removeprefix('module.'):value for key,value in weights[k].items()}
            if "estimator.input_pos" in checkpoint:checkpoint["estimator.input_pos"]=model.state_dict()["estimator.input_pos"]
            missing,extra=model.load_state_dict(checkpoint,strict=False)
            if set(missing)-{"estimator.t_embedder.freqs"}:raise ValueError(f'Incomplete {k} checkpoint: {missing[:4]}')
            model.eval().to(device)
        del checkpoint,weights
        self.model.cfm.estimator.setup_caches(max_batch_size=2,max_seq_length=3072)
        self.f0=RMVPE(str(M/'pitch/rmvpe.pt'),is_half=False,device='cpu')
        self.style=CAMPPlus(feat_dim=80,embedding_size=192)
        self.style.load_state_dict(torch.load(M/'style/campplus_cn_common.bin',map_location='cpu',weights_only=True))
        self.style.eval()
        self.extract=WhisperFeatureExtractor.from_pretrained(str(M/'whisper'))
        self.encoder=WhisperModel.from_pretrained(str(M/'whisper'),dtype=torch.float16 if device=='mps' else torch.float32).encoder.eval().to(device)
        self.vocoder=BigVGAN(load_hparams_from_json(str(M/'vocoder/config.json')),use_cuda_kernel=False)
        generator=torch.load(M/'vocoder/bigvgan_generator.pt',map_location='cpu',weights_only=True)['generator']
        if any(k.endswith('weight_g') for k in generator):
            self.vocoder.load_state_dict(generator)
            self.vocoder.remove_weight_norm()
        else:
            self.vocoder.remove_weight_norm()
            self.vocoder.load_state_dict(generator)
        self.vocoder.eval().to(device)
    def condition(self,audio,shift=0):
        x=soxr.resample(audio,RATE,16000)
        frames=len(audio)//512
        features=self.extract(x,sampling_rate=16000,return_tensors='pt').input_features
        hidden=self.encoder(features.to(device=self.device,dtype=self.encoder.dtype)).last_hidden_state
        hidden=hidden[:,:len(x)//320+1].float()
        f0=self.f0.infer_from_audio(torch.from_numpy(x),thred=.03).astype('f')
        f0[f0>1]*=2.0**(shift/12)
        lens=torch.tensor([frames],device=self.device)
        cond=self.model.length_regulator(hidden,ylens=lens,n_quantizers=3,f0=torch.from_numpy(f0).to(self.device)[None])[0]
        return cond,x
    def reference(self,audio):
        from modules.audio import mel_spectrogram
        # Select a clear contiguous reference rather than long leading silence.
        width=RATE*10
        if len(audio)>width:
            starts=list(range(0,len(audio)-width+1,RATE//2))+[len(audio)-width]
            i=max(starts,key=lambda a:rms(audio[a:a+width]))
            audio=audio[i:i+width]
        audio=norm(audio)
        self.prompt,x=self.condition(audio)
        bank=torchaudio.compliance.kaldi.fbank(torch.from_numpy(x)[None],num_mel_bins=80,dither=0,sample_frequency=16000)
        self.speaker=self.style((bank-bank.mean(dim=0,keepdim=True))[None]).to(self.device)
        self.mel=mel_spectrogram(torch.from_numpy(audio)[None],n_fft=2048,num_mels=128,sampling_rate=RATE,hop_size=512,win_size=2048,fmin=0,fmax=None,center=False).to(self.device)
    def convert(self,audio,shift,steps):
        n=len(audio)
        padded=np.pad(audio,(0,max(RATE*2,math.ceil(n/512)*512)-n))
        cond,_=self.condition(padded,shift)
        mixed=torch.cat([self.prompt,cond],dim=1)
        lens=torch.tensor([mixed.size(1)],device=self.device)
        mel=self.model.cfm.inference(mixed,lens,self.mel,self.speaker,None,steps,inference_cfg_rate=.7)
        converted=self.vocoder(mel[:,:,self.mel.shape[-1]:].float()).flatten().cpu().numpy()
        if len(converted)<n or not np.isfinite(converted).all():raise ValueError('Invalid generated samples')
        return converted[:n]

@torch.inference_mode()
def change(source,ref,settings,device=DEVICE):
    start=35 if settings['mode']=='cover' else 7
    progress(start,f'Loading Seed-VC on {"Apple GPU" if device=="mps" else "CPU"}')
    engine=VoiceConverter(device)
    progress(start+6,'Learning the sound of your voice')
    engine.reference(ref)
    source=np.ascontiguousarray(source,dtype='f')
    result=np.zeros((len(source),1),dtype='f')
    steps={'draft':10,'standard':30,'high':45}[settings['quality']]
    window=RATE*12
    overlap=RATE//2
    peak=float(np.max(np.abs(source)))
    if peak<.0005:raise AudioProblem('No vocals detected. Choose audio with a clear lead voice.')
    for i,n,a,b in slices(len(source),window,overlap):
        progress(start+9+(92-start-9)*i/n,f'Converting the voice · {i+1} of {n}')
        src=source[a:b]
        if rms(src)<max(.0002,peak*.0009):
            out=np.zeros_like(src)
        else:
            out=engine.convert(src,settings['pitch'],steps)
            # Attenuate hallucinated breaths during instrumental breaks.
            block=441
            env=np.sqrt((np.pad(src**2,(0,(-len(src))%block))).reshape(-1,block).mean(1))
            from scipy.ndimage import maximum_filter1d,gaussian_filter1d
            gate=gaussian_filter1d(np.clip(maximum_filter1d(env,15)/(peak*.009),0,1),2.5)
            out*=np.repeat(gate,block)[:len(src)]
        blend(result,out[:,None],a,b,overlap)
        if device=='mps':torch.mps.empty_cache()
    out=result[:,0]
    if rms(out)<.00006:raise AudioProblem('No voice was generated. Try a different source and a clean voice sample.')
    return out*min(8,rms(source)/rms(out))

@torch.inference_mode()
def speak(ref,settings,device=DEVICE):
    progress(9,'Loading OmniVoice')
    from omnivoice import OmniVoice
    model=OmniVoice.from_pretrained(str(M/'speech'),device_map=device,dtype=torch.float32 if settings['language'] in ('te','auto') or device!='mps' else torch.float16,asr_model_name=str(M/'whisper'),asr_device='cpu')
    text=settings.get('transcript') or None
    progress(29,'Reading your voice sample' if text else 'Transcribing your sample on this computer')
    prompt=model.create_voice_clone_prompt(ref_audio=str(ref),ref_text=text)
    if not str(prompt.ref_text).strip():raise AudioProblem('Please enter the words from the recording under Your voice.')
    model._asr_pipe=None
    release()
    progress(49,'Generating speech in your voice')
    language=settings['language']
    steps={'draft':12,'standard':24,'high':36}[settings['quality']]
    script=unicodedata.normalize('NFC',settings['text']).strip()
    telugu=language=='te' or (language=='auto' and re.search(r'[ఀ-౿]',script))
    if telugu and re.search(r'[ఀ-౿]',script):
        parts=[]
        for phrase in re.split(r'(?<=[.!?।])\s+|[\r\n]+',script):
            if not phrase.strip():continue
            if parts and len(parts[-1])<14 and len(parts[-1])+len(phrase)<80:
                parts[-1]+=' '+phrase.strip()
            else:parts.append(phrase.strip())
        audio=[]
        for i,phrase in enumerate(parts):
            progress(49+43*i/len(parts),f'Speaking Telugu · {i+1} of {len(parts)}')
            timing={}
            if len(phrase)<=115 and re.search(r'[ఀ-౿]',phrase):
                timing['duration']=max(1.15,len(phrase)*.115)/settings['speed']
            else:timing['speed']=settings['speed']
            out=model.generate(text=phrase,language='te',voice_clone_prompt=prompt,num_step=max(steps,36),**timing)[0]
            if i:audio.append(np.zeros(round(.16*model.sampling_rate),dtype='f'))
            audio.append(np.asarray(out,dtype='f').reshape(-1))
        result=np.concatenate(audio)
    else:
        result=model.generate(text=script,language=None if language=='auto' else language,voice_clone_prompt=prompt,speed=settings['speed'],num_step=steps)[0]
    return norm(np.asarray(result,dtype='f').reshape(-1)),model.sampling_rate

def try_device(fn,*args):
    try:return fn(*args)
    except (RuntimeError,NotImplementedError) as e:
        if DEVICE!='mps' or not any(k in str(e).lower() for k in ['mps','metal','float16','half','gpu']):raise
        traceback.print_exc()
    release()
    progress(10,'Retrying on the CPU')
    return fn(*args,device='cpu')

def main(d):
    cfg=json.loads((d/'params.json').read_text())
    mode=cfg['mode']
    print('Device:',DEVICE)
    if mode=='tts':
        audio,sr=try_device(speak,d/'voice.wav',cfg)
    else:
        sr=RATE
        src,_=sf.read(d/'source.wav',dtype='float32',always_2d=True)
        ref,_=sf.read(d/'voice.wav',dtype='float32')
        offset=cfg.get('preview',-1)
        if offset>=0:
            start=int(offset*RATE)
            src=src[start:start+RATE*15].copy()
        vocal=separate(src) if mode=='cover' else src
        release()
        solo=try_device(change,vocal.mean(axis=1),ref,cfg)
        if mode=='cover':
            progress(94,'Mixing the voice with the original music')
            music=src-vocal
            audio=music*10**(cfg['music']/20)+solo[:,None]*10**(cfg['level']/20)
            if not np.isfinite(audio).all():raise AudioProblem('Could not mix this recording.')
            audio*=min(1,.96/max(.001,np.abs(audio).max()))
        else:audio=norm(solo)
    progress(97,'Writing WAV and MP3 files')
    sf.write(d/'out.wav',audio,sr,subtype='PCM_16')
    subprocess.run([FFMPEG,'-v','error','-nostdin','-y','-i',str(d/'out.wav'),'-codec:a','libmp3lame','-q:a','1',str(d/'out.mp3')],check=True)

if __name__=='__main__':
    try:main(Path(sys.argv[1]))
    except AudioProblem as e:
        print('PT:'+json.dumps({'error':str(e)}))
        sys.exit(1)
