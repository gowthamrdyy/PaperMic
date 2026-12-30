'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const icon=(name,n=18)=>`<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const action=(id,label,ico,cls='btn',data='')=>`<button class="${cls}" data-action="${id}" ${data}>${ico?icon(ico,17):''}${label}</button>`;
const tiny=(id,ico,label,data='')=>action(id,'',ico,'icon',`title="${label}" aria-label="${label}" ${data}`);
const time=s=>isFinite(s)&&s>=0?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'0:00';
const size=bytes=>(bytes/1024/1024).toFixed(1)+' MB';
const fmtDate=ts=>new Date(ts*1000).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const modes={cover:['Source song','Create cover','Song cover'],tts:['Your script','Generate speech','Text to speech'],convert:['Source audio','Change voice','Voice changer']};
const languages={te:'Telugu',ta:'Tamil',ml:'Malayalam'};
const examples={te:'నమస్కారం! ఇది నా గొంతులో వినిపించే చిన్న కథ. ఒక ఊరిలో ఒక చిలుక ఉండేది.',ta:'வணக்கம்! இன்று ஒரு இனிய பாடலைக் கேட்போம்.',ml:'നമസ്കാരം! ഇന്ന് നമുക്കൊരു മനോഹരമായ പാട്ട് കേൾക്കാം.',en:'Welcome to PaperMic. Let’s listen to something new today.',auto:'హాయ్! Welcome to PaperMic.'};
function pref(name,def){return localStorage.getItem('pt-'+name)||def}
const options=(obj,value)=>Object.entries(obj).map(([k,v])=>`<option value="${k}" ${value===k?'selected':''}>${v}</option>`).join('');
const state={mode:'tts',source:null,reference:null,lang:['te','ta','ml'].includes(pref('language','te'))?pref('language','te'):'te',settings:{match:"normal",pitch:0,level:0,music:0,speed:1,quality:pref('quality','standard')},profiles:[],results:[],job:null,page:'studio',health:null};
let compareUrl=null,compareStart=0,previewAt=-1;
let fileTarget,recorder=null,errorTimer,playing=null,pending=false,pollTimer;
const modal=$('#modal');
$$('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon,e.closest('.bare')?16:e.closest('.tabs,.primary,.icon')?20:18));
function toast(msg){
 if(modal.open){$('#modalError').textContent=msg;return}
 clearTimeout(errorTimer);$('#toast').textContent=msg;$('#toast').hidden=false;errorTimer=setTimeout(()=>$('#toast').hidden=true,5000)
}
function show(title,body){
 $('#toast').hidden=true;
 modal.innerHTML=`<div class="between"><h2 id="dialogTitle">${title}</h2>${tiny('close','X','Close')}</div><div class="dialogbody">${body}<div class="error" role="alert" id="modalError"></div></div>`;
 if(!modal.open)modal.showModal()
}
function pause(){if(playing)playing.pause()}
function closeModal(){if(modal.open)modal.close()}
function signal(ico){
 const bars=[7,10,6,14,19,10,24,29,14,20,37,18,30,16,41,27,12,24,10];
 const band='<span>'+bars.map(h=>`<b style="height:${h}px"></b>`).join('')+'</span>';
 return `<div class="signal" aria-hidden="true">${band}<span class="badge">${icon(ico,27)}</span>${band}</div>`
}
function player(url,seconds=0){
 return `<div class="player"><button class="round" data-action="play" aria-label="Play">${icon('Play',17)}</button><audio preload="metadata" src="${esc(url)}"></audio><input type="range" min="0" max="1000" value="0" aria-label="Audio position"><span>${time(seconds)}</span></div>`
}
function renderClip(key){
 let file=state[key],ref=key==='reference',area=$('#'+key);
 if(ref)$('#transcriptField').hidden=!(file&&state.mode==='tts');
 if(!file){
  area.innerHTML=ref?`<div class="drop sample" data-drop="reference">${signal('Mic')}<div class="row">${action('record','Record','Mic','btn dark')}${action('upload-voice','Upload voice','Upload')}</div><small>Use 5–20 seconds of clear, solo voice</small></div>`:
   `<button class="drop song" data-drop="source" data-action="upload-song">${signal('CloudUpload')}<strong>Drop ${state.mode==='cover'?'a song':'audio'} here or <span class="browse">browse</span></strong><small>MP3, WAV, M4A or FLAC · Up to 150 MB</small></button>`;
  return
 }
 area.innerHTML=`<div class="loaded ${ref?'':'warm'}" data-drop="${key}"><div class="row"><span class="badge">${icon(ref?'Mic':'FileMusic',22)}</span><div class="clip-title"><strong>${esc(file.name)}</strong><small>${file.id?'Saved voice':size(file.blob.size)}</small></div>${tiny('remove','X','Remove audio','data-key="'+key+'"')}</div>${player(file.url,file.duration)}<div class="row">${action(ref?'upload-voice':'upload-song','Replace','RefreshCw','link')}${ref?(!file.id?action('save','Save voice','Save','link'):''):action('preview',previewAt<0?'Try a 15s preview':'Use full track','Clock','link')}</div></div>`;
}
function showPreviewLabel(){
 if($('#create').disabled)return;
 const label=previewAt<0||state.mode==='tts'?modes[state.mode][1]:'Create preview · '+time(previewAt);
 $('#create').innerHTML=icon('Sparkles',20)+label
}
function preview(){
 if(previewAt>=0){previewAt=-1;renderClip('source');showPreviewLabel();return}
 const a=$('#source audio'),seconds=a?.duration;
 if(!Number.isFinite(seconds))return toast('Wait for the track to finish loading or try a WAV file.');
 if(seconds<=15)return toast('This track is already 15 seconds or shorter.');
 pause();
 const v=Math.min(Math.floor(seconds-15),Math.floor(a.currentTime));
 show('Preview a section',`<p>Choose where the 15-second clip begins. Try a section with clear vocals.</p><div class="between"><b id="from">${time(v)}</b><span id="until">${time(v+15)}</span></div><input style="width:100%" aria-label="Preview start" id="previewStart" type="range" min="0" max="${Math.floor(seconds-15)}" value="${v}">${action('preview-confirm','Use this section','Check','primary')}`);
 $('#previewStart').oninput=e=>{$('#from').textContent=time(+e.target.value);$('#until').textContent=time(+e.target.value+15)}
}
function changeMode(mode){
 state.mode=mode;
 $('#banner').dataset.mode=mode;
 $('#banner h1').innerHTML=mode==='tts'?'Your words. <em>Your voice.</em>':mode==='cover'?'Song <em>cover</em>':'Voice <em>changer</em>';
 $('#banner p').textContent=mode==='tts'?'Narrate in Telugu, Tamil or Malayalam.':mode==='cover'?'Preview · Singing may sound different from your voice.':'In development · Best with isolated speech or vocals.';

 $$('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
 $('#sourceTitle').textContent=modes[mode][0];$('#source').hidden=mode==='tts';$('#scriptField').hidden=mode!=='tts';
 $('#sourceExtra').innerHTML=mode==='tts'?`<select id="language" aria-label="Speech language">${options(languages,state.lang)}</select>`:'';
 $('#mix span').textContent=mode==='cover'?'Mix settings':mode==='tts'?'Speech settings':'Voice settings';
 showPreviewLabel();
 renderClip('source');renderClip('reference');renderAdjustments();if(mode==='tts')$('#quality').parentElement.hidden=true;
}
const qualities={draft:'Quick',standard:'Balanced',high:'High quality'};
function renderAdjustments(){
 const slider=(key,label,min,max,step,unit)=>`<div><label for="${key}">${label}<output>${+state.settings[key]}${unit}</output></label><input type="range" id="${key}" data-slider="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${state.settings[key]}"></div>`;
 $('#adjustments').innerHTML=(state.mode==='tts'?slider('speed','Speed',.75,1.3,.05,'×'):slider('pitch','Vocal pitch',-12,12,1,' st'))+
 (state.mode==='cover'?slider('level','Voice volume',-18,9,1,' dB')+slider('music','Music volume',-30,6,1,' dB'):'')+
 (state.mode==='tts'?'':`<div><label for="match">Voice match</label><select id="match">${options({normal:'Standard',close:'Closer · 2 takes'},state.settings.match)}</select></div>`)+
 `<div><label for="quality">Quality</label><select id="quality">${options(qualities,state.settings.quality)}</select></div>`
}
function updateClip(key,file){
 pause();const old=state[key];if(old?.blob)URL.revokeObjectURL(old.url);state[key]=file;
 if(key==='reference'){$('#transcript').value=file?.transcript||''}
 else {previewAt=-1;showPreviewLabel()}
 renderClip(key)
}
function upload(key){fileTarget=key;$('#audioFile').value='';$('#audioFile').click()}
function receive(key,blob){
 if(!blob)return;
 if(blob.size>(key==='reference'?24:150)*1024*1024)return toast(key==='reference'?'Voice samples must be under 24 MB.':'Choose audio under 150 MB.');
 if(!blob.size||(!blob.type.startsWith('audio/')&&!/\.(mp3|wav|flac|ogg|m4a|webm|aac|opus|aiff?)$/i.test(blob.name)))return toast('Choose a valid audio file.');
 const url=URL.createObjectURL(blob),probe=new Audio(url);
 probe.onloadedmetadata=()=>{
  if(state[key]?.url!==url||!Number.isFinite(probe.duration))return;
  state[key].duration=probe.duration;
  const readout=$('#'+key+' .player span');if(readout)readout.textContent=time(probe.duration);
  if(key==='reference'&&(probe.duration<3||probe.duration>30.1)){updateClip(key,null);toast('Choose a voice recording between 3 and 30 seconds.')}
 };
 updateClip(key,{name:blob.name,blob,url})
 if(key==='source'&&state.mode==='cover'&&/vocals?|acapella/i.test(blob.name)){
  toast('Vocals only? Choose Voice changer to skip separation and keep the original singer out of the backing track.')
 }
}
$('#audioFile').onchange=e=>receive(fileTarget,e.target.files[0]);
for(const name of ['dragover','dragleave','drop'])document.addEventListener(name,e=>{
 if(!e.dataTransfer?.types.includes('Files'))return;
 e.preventDefault();const box=e.target.closest('[data-drop]');if(!box||modal.open)return;
 box.classList.toggle('over',name==='dragover');if(name==='drop')receive(box.dataset.drop,e.dataTransfer.files[0])
});
async function api(url,opts={}){
 const r=await fetch('/api/'+url,{...opts,headers:{'X-PaperMic':'studio',...opts.headers}});
 if(!r.ok){const body=await r.json().catch(()=>({}));throw Error(typeof body.detail==='string'?body.detail:'The request failed. Check the audio and try again.')}
 return r.json()
}
function recordingDialog(){
 pause();show('Record your voice',`<p>Find a quiet spot and speak or sing naturally. Aim for 5–10 seconds with no background music.</p>
 <div class="record"><div class="signal"><span>${'<b style="height:4px"></b>'.repeat(38)}</span></div><strong id="clock">0:00</strong><small>30 second limit</small></div>
 <p>Try reading this aloud</p><p lang="${state.lang}">${examples[state.lang]}</p>
 ${action('start','Start recording','Mic','primary')}`)
}
async function record(){
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Recording requires a recent browser on localhost. You can still upload a sample.');
 const start=$('[data-action="start"]');start.disabled=true;
 let stream;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})}
 catch{start.disabled=false;throw Error('Allow microphone access in your browser and system settings, or upload a recording.')}
 if(!modal.open||!start.isConnected){stream.getTracks().forEach(t=>t.stop());return}
 try{
  const rec=new MediaRecorder(stream),chunks=[],ctx=new AudioContext(),node=ctx.createAnalyser();
  ctx.createMediaStreamSource(stream).connect(node);node.fftSize=256;
  const bytes=new Uint8Array(node.frequencyBinCount),bars=$$('.record b');
  const begin=performance.now();
  recorder=rec;rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  rec.onstop=()=>{
   clearInterval(rec.timer);stream.getTracks().forEach(t=>t.stop());ctx.close();if(recorder===rec)recorder=null;
   if(rec.discard)return;
   if(performance.now()-begin<3000){recordingDialog();toast('Record at least 3 seconds.');return}
   const type=rec.mimeType.split(';')[0];closeModal();receive('reference',new File(chunks,['My recording.'+(type.includes('mp4')?'m4a':'webm')],{type}));location.hash='studio'
  };
  rec.start(250);
  start.outerHTML=action('stop','Finish recording','Square','primary');
  rec.timer=setInterval(()=>{
   if(!modal.open)return;const s=(performance.now()-begin)/1000;$('#clock').textContent=time(s);
   node.getByteFrequencyData(bytes);bars.forEach((b,i)=>b.style.height=4+bytes[i]*.22+'px');
   if(s>=29.7&&rec.state!=='inactive')rec.stop()
  },90)
 }catch(e){stream.getTracks().forEach(t=>t.stop());start.disabled=false;throw e}
}
modal.addEventListener('close',()=>{if(recorder&&recorder.state!=='inactive'){recorder.discard=true;recorder.stop()}});
modal.addEventListener('click',e=>{if(e.target===modal){const b=modal.getBoundingClientRect();if(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom)closeModal()}});
function pick(){
 show('Saved voices',state.profiles.length?state.profiles.map(v=>`<button data-action="select-voice" data-id="${v.id}" class="pick-row"><span class="badge green">${icon('Mic')}</span><div class="clip-title"><strong>${esc(v.name)}</strong><small>${time(v.duration)}</small></div>${icon('ChevronRight')}</button>`).join(''):`<p>Record or upload a voice, then choose <b>Save voice</b> to reuse it here.</p><div class="row">${action('record','Record','Mic','btn dark')}${action('upload-voice','Upload voice','Upload')}</div>`)
}
function saveDialog(){
 show('Save voice',`<label>Voice name<input type="text" maxlength="60" id="voiceName" value="${esc(state.reference.name.replace(/\.[^.]+$/,''))}"></label>
 <label>Words in the recording <small>Required for speech</small><input type="text" id="voiceScript" maxlength="600" value="${esc($('#transcript').value)}"></label><p>Only save your own voice or a voice you have permission to use. This recording stays on this computer.</p>${action('save-confirm','Save voice','Save','primary')}`);
 $('#voiceName').select()
}
async function saveVoice(button){
 const name=$('#voiceName').value.trim();if(!name)return toast('Enter a name for this voice.');
 const data=new FormData();data.set('sample',state.reference.blob);data.set('name',name);data.set('transcript',$('#voiceScript').value.trim());
 button.disabled=true;
 try{const v=await api('voices',{method:'POST',body:data});closeModal();selectVoice(v);await refresh();toast('Voice saved on this computer.')}
 finally{button.disabled=false}
}
function selectVoice(v){
 closeModal();location.hash='studio';
 updateClip('reference',{...v,url:'/audio/voices/'+v.id+'.wav'})
}
const media=(id,type='wav')=>'/audio/library/'+id+'.'+type;
const downloads=(v)=>['wav','mp3'].map(t=>`<a class="download" href="${media(v.id,t)}" download="${esc(v.name)}.${t}">${icon('Download',15)}${t.toUpperCase()}</a>`).join('');
function listItem(v,isVoice=false){
 const data='data-id="'+v.id+'" data-kind="'+(isVoice?'voices':'library')+'"';
 return `<div class="item"><span class="badge ${isVoice?'green':''}">${icon(isVoice?'Mic':v.mode==='tts'?'Speech':'Music4',20)}</span><div class="clip-title"><strong title="${esc(v.name)}">${esc(v.name)}</strong><small>${isVoice?'Voice sample':modes[v.mode][2]} · ${fmtDate(v.created)}</small></div>
 ${player(isVoice?'/audio/voices/'+v.id+'.wav':media(v.id),v.duration)}
 ${isVoice?action('select-voice','Use voice',null,'btn',data):downloads(v)}${tiny('delete','Trash2','Delete',data)}</div>`
}
function renderCollections(){
 for(const key of ['voices','library']){
  const voice=key==='voices',items=voice?state.profiles:state.results;
  $('#'+key).innerHTML=`<div class="titleline"><div><h1>${voice?'My <em>voices</em>':'Library'}</h1><p class="quiet">${voice?'Save a voice once and use it across your projects.':'Play and download your finished audio.'}</p></div>${action(voice?'new-voice':'home',voice?'Add voice':'Open studio',voice?'Plus':'ArrowRight','btn dark')}</div><div class="item-list">${items.length?items.map(v=>listItem(v,voice)).join(''):`<div class="empty"><div class="badge green">${icon(voice?'Mic':'LibraryBig',25)}</div><h2>${voice?'No saved voices yet':'No creations yet'}</h2><p>${voice?'Record or upload a sample in the studio and save it here.':'Your first cover or speech recording will appear here.'}</p>${action('home','Go to studio','AudioLines','btn')}</div>`}</div>`
 }
 $('#recent').innerHTML=state.results.length&&!state.job?`<div class="between"><h2>Recent creations</h2><a href="#library" class="link">View library ${icon('ArrowRight',15)}</a></div><div class="item-list">${state.results.slice(0,3).map(v=>listItem(v)).join('')}</div>`:'';
}
async function refresh(){
 const data=await api('state');state.profiles=data.voices;state.results=data.library;state.health=data.health;
 renderCollections();updateHealth();
 if(data.running&&!state.job)watch(data.running)
}
function updateHealth(){
 const ready=state.health?.tts;
 $('#connected').classList.toggle('waiting',!ready);$('#connected').title=ready?'Speech model ready · Manage models':'Check local model status';
 $('#connected span:last-child').textContent=ready?'Models':'Download models'
}
function route(){
 pause();const name=location.hash.slice(1);state.page=['voices','library'].includes(name)?name:'studio';
 for(const el of $$('[data-nav]')){let on=el.dataset.nav===state.page;el.classList.toggle('active',on);$('#'+el.dataset.nav).hidden=!on}
 $('#banner').hidden=state.page!=='studio';window.scrollTo(0,0)
}
window.addEventListener('hashchange',route);
let monitor;
async function showStatus(){
 clearTimeout(monitor);
 const m=await api('models'),gb=x=>(x/1e9).toFixed(2)+' GB';
 state.health=await api('health');updateHealth();
 const rows=[['speech','IndicF5 · Text to speech'],['cover','Song cover & voice changer · Experimental'],['all','All models']];
 const content=rows.map(([id,label])=>m[id].ready&&id==='all'?'':`<div class="between"><div><b>${label}</b><br><small>${m[id].ready?'Installed':gb(m[id].remaining)+' remaining'}</small></div>${m[id].ready?icon('Check'):m.active?'':action('install','Download','Download','btn dark','data-kind="'+id+'"')}</div>`).join('');
 const now=m.active?m[m.active]:null;
 const access=m.speech.ready||now?'':'<p>For IndicF5, request <a style="display:inline;text-decoration:underline" href="https://huggingface.co/ai4bharat/IndicF5" target="_blank" rel="noopener">model access</a>, then use a <a style="display:inline;text-decoration:underline" href="https://huggingface.co/settings/tokens" target="_blank" rel="noopener">Hugging Face read token</a> with gated model access.</p><label>Read token<input id="hfRead" type="password" autocomplete="off" maxlength="256" placeholder="Only for the speech download"></label>';
 show('Voice models',access+content+(now?`<progress value="${now.total-now.remaining}" max="${now.total}"></progress><p>Downloading and checking files · ${Math.floor(100*(1-now.remaining/now.total))}%</p>`:'')+`<p class="warning">${esc(m.error)}</p><p>${state.health.free} GB free. Shared files download once. Audio is processed locally. IndicF5 needs an exact recording transcript.</p>`);
 if(now)monitor=setTimeout(()=>{if(modal.open&&$('#dialogTitle').textContent==='Voice models')showStatus().catch(e=>toast(e.message))},1400)
}
function settings(){
 show('Studio settings',`<label>Default language for speech<select id="defaultLang">${options(languages,state.lang)}</select></label><label>Cover and conversion quality<select id="defaultQuality">${options(qualities,state.settings.quality)}</select></label><p>High quality runs more processing steps. Quick is useful for short tests.</p>${action('status','Download voice models','HardDrive','link')}<br>${action('guide','How it works','CircleHelp','link')}${action('apply','Save settings','Check','primary')}`)
}
function guide(){
 show('How it works',`<h3>1 · Choose your source</h3><p>Choose Telugu, Tamil or Malayalam. Enter your new words in the native script. Song cover is a preview and Voice changer is in development. Both can vary in voice similarity.</p><h3>2 · Add your voice</h3><p>Record 5–20 seconds in a quiet room. Use a clean singing sample for covers or natural speech for narration. Save a voice to use it again.</p><h3>3 · Listen and export</h3><p>Start with a short clip. Full songs can take several minutes. Pitch changes affect the vocal alone. Finished WAV and MP3 files appear in Library.</p><p>Use only your own audio and voices or ones you have permission to use. IndicF5 needs an exact recording transcript.</p>${action('close','Got it',null,'btn dark')}`)
}
function busy(on){
 $('#create').disabled=on;
 $$('.tabs button').forEach(x=>x.disabled=on);
 if(!on)showPreviewLabel()
}
async function generate(){
 if(pending)return;
 if(!state.health?.[state.mode]){await showStatus();return}
 if(state.mode==='tts'&&!$('#script').value.trim()){$('#script').focus();return toast('Enter the words you want to hear.')}
 if(state.mode!=='tts'&&!state.source)return toast('Choose a source audio file first.');
 
 if(!state.reference)return toast('Record, upload or choose a saved voice first.');
 if(state.mode==='tts'&&!$('#transcript').value.trim()){$('#transcript').focus();return toast('Enter the exact words from your voice recording.')}
 pending=true;pause();busy(true);
 try{
  const data=new FormData();data.set('mode',state.mode);
  if(state.mode!=='tts')data.set('source',state.source.blob);
  data.set('preview',state.mode==='tts'?-1:previewAt);
  if(state.reference.id)data.set('voice',state.reference.id);else data.set('sample',state.reference.blob);
  data.set('text',state.mode==='tts'?$('#script').value.trim():'');data.set('transcript',$('#transcript').value.trim());
  data.set('language',state.lang);
  for(let [key,value] of Object.entries(state.settings))data.set(key,value);
  $('#create').textContent='Preparing audio…';
  const original=state.mode!=='tts'?state.source.blob:null,start=Math.max(0,previewAt);
  const job=await api('jobs',{method:'POST',body:data});
  if(compareUrl)URL.revokeObjectURL(compareUrl);
  compareUrl=original?URL.createObjectURL(original):null;compareStart=start;watch(job);window.setTimeout(()=>$('#job').scrollIntoView({behavior:'smooth',block:'nearest'}),80)
 }catch(e){busy(false);toast(e.message)}finally{pending=false}
}
function watch(j){
 clearTimeout(pollTimer);state.job=j;const el=$('#job');el.hidden=false;$('#recent').hidden=true;
 const live=j.status==='running';
 busy(live);
 if(live){
  $('#create').textContent='Processing…';
  el.innerHTML=`<div class="result"><div class="between"><div><h2>${esc(j.stage)}</h2><small>${esc(j.name)} · ${Math.round(j.progress)}%</small></div>${action('cancel','Cancel','X','btn')}</div><progress max="100" value="${j.progress}"></progress></div>`;
  const poll=async()=>{try{watch(await api('jobs/'+j.id))}catch{toast('Reconnecting to the local studio…');pollTimer=setTimeout(poll,4000)}};
  pollTimer=setTimeout(poll,1300)
 }else{
  if(j.status==='done'){
   const v=j.result;
   el.innerHTML=`<div class="result"><div class="between"><div><h2>${esc(v.name)}</h2><small>Saved to your library · ${time(v.duration)}</small></div>${tiny('dismiss','X','Close result')}</div>${compareUrl?'<div class="compare"><button data-action="listen-mix" aria-pressed="true">Converted</button><button data-action="listen-source" aria-pressed="false">Original</button></div>':''}${player(media(v.id),v.duration)}<div class="between"><a class="link" href="#library">View library ${icon('ArrowRight',15)}</a><div class="row">${downloads(v)}</div></div></div>`
  }else{
   el.innerHTML=`<div class="result between"><div><h2>${j.status==='cancelled'?'Cancelled':'Couldn’t finish this recording'}</h2><p class="quiet">${esc(j.error||'You can adjust the inputs and try again.')}</p></div>${tiny('dismiss','X','Dismiss')}</div>`
  }
  refresh().catch(()=>{})
 }
}
function dismiss(){if(compareUrl)URL.revokeObjectURL(compareUrl);compareUrl=null;state.job=null;$('#job').hidden=true;$('#job').innerHTML='';$('#recent').hidden=false;renderCollections()}
function switchTrack(original){
 const a=$('#job audio'),duration=state.job.result.duration;
 let at=Math.min(duration,Math.max(0,a.currentTime-Number(a.dataset.offset||0))),wasPlaying=!a.paused;
 a.pause();
 const offset=original?compareStart:0;
 a.dataset.offset=offset;a.dataset.length=duration;
 a.onloadedmetadata=()=>{a.currentTime=at+offset;if(wasPlaying)playAudio($('#job .round'))};
 a.src=original?compareUrl:media(state.job.id);
 $$('#job .compare button').forEach(b=>b.setAttribute('aria-pressed',String(original===(b.dataset.action==='listen-source'))))
}
function playAudio(button){
 const area=button.closest('.player'),audio=area.querySelector('audio'),range=area.querySelector('input'),clock=area.querySelector('span');
 if(!audio.paused){audio.pause();return}
 pause();playing=audio;
 const draw=()=>{button.innerHTML=icon(audio.paused?'Play':'Pause',17);button.setAttribute('aria-label',audio.paused?'Play':'Pause')};
 audio.onpause=audio.onplay=draw;
 audio.ontimeupdate=()=>{
  const at=audio.currentTime-Number(audio.dataset.offset||0),length=Number(audio.dataset.length)||audio.duration;
  if(at>=length&&audio.dataset.length){audio.pause();audio.currentTime=Number(audio.dataset.offset||0);return}
  range.value=at/length*1000||0;clock.textContent=time(Math.max(0,at))
 };
 audio.onended=()=>{range.value=0;clock.textContent=time(audio.duration)};
 audio.play().catch(()=>toast('This browser cannot preview the file. Try WAV or MP3.'))
}
document.addEventListener('input',e=>{
 const t=e.target;if(t.id==='script')$('#count').textContent=t.value.length+' / 900';
 if(t.dataset.slider){state.settings[t.dataset.slider]=+t.value;t.previousElementSibling.querySelector('output').textContent=t.value+t.dataset.unit}
 if(t.closest('.player')&&t.type==='range'){
  const a=t.previousElementSibling;if(isFinite(a.duration)){const position=(Number(a.dataset.length)||a.duration)*t.value/1000;a.currentTime=position+Number(a.dataset.offset||0);t.nextElementSibling.textContent=time(position)}
 }
});
document.addEventListener('change',e=>{
 if(e.target.id==='language')state.lang=e.target.value;
 if(e.target.id==='match')state.settings.match=e.target.value;
 if(e.target.id==='quality')state.settings.quality=e.target.value
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.mode){pause();changeMode(b.dataset.mode);return}
 const {action:act,id,kind}=b.dataset;
 try{
 switch(act){
 case 'home':location.hash='studio';break;
 case 'close':closeModal();break;
 case 'settings':settings();break;
 case 'apply':
  state.lang=$('#defaultLang').value;state.settings.quality=$('#defaultQuality').value;
  localStorage.setItem('pt-language',state.lang);localStorage.setItem('pt-quality',state.settings.quality);
  closeModal();changeMode(state.mode);toast('Settings saved.');break;
 case 'install':b.disabled=true;try{const body=new FormData();if(kind!=='cover'&&$('#hfRead'))body.set('token',$('#hfRead').value);await api('models/'+kind,{method:'POST',body});await showStatus()}finally{b.disabled=false}break;
 case 'refresh':case 'status':await showStatus();break;
 case 'guide':guide();break;
 case 'upload-song':upload('source');break;
 case 'upload-voice':closeModal();location.hash='studio';upload('reference');break;
 case 'remove':updateClip(b.dataset.key,null);break;
 case 'play':playAudio(b);break;
 case 'preview':preview();break;
 case 'preview-confirm':previewAt=+$('#previewStart').value;closeModal();renderClip('source');showPreviewLabel();break;
 case 'listen-mix':case 'listen-source':if(b.getAttribute('aria-pressed')!=='true')switchTrack(act==='listen-source');break;
 case 'new-voice':show('Add a voice',`<p>Add a clean recording in the studio, then choose <b>Save voice</b> to name it.</p><div class="row">${action('record','Record','Mic','btn dark')}${action('upload-voice','Upload voice','Upload')}</div>`);break;
 case 'pick':pick();break;
 case 'record':recordingDialog();break;
 case 'start':await record();break;
 case 'stop':if(recorder?.state==='recording')recorder.stop();break;
 case 'save':saveDialog();break;
 case 'save-confirm':await saveVoice(b);break;
 case 'select-voice':selectVoice(state.profiles.find(v=>v.id===id));break;
 case 'delete':show(kind==='voices'?'Delete this voice?':'Delete this recording?',`<p>${kind==='voices'?'This removes the saved voice sample. Your finished audio will stay in the library.':'Both WAV and MP3 will be removed from this computer.'}</p><div class="row">${action('close','Keep',null,'btn')}${action('delete-confirm','Delete','Trash2','btn warning',`data-id="${id}" data-kind="${kind}"`)}</div>`);break;
 case 'delete-confirm':await api(kind+'/'+id,{method:'DELETE'});closeModal();if(state.reference?.id===id)updateClip('reference',null);if(state.job?.id===id)dismiss();await refresh();break;
 case 'example':$('#script').value=examples[state.lang];$('#script').dispatchEvent(new Event('input',{bubbles:true}));$('#script').focus();break;
 case 'mix':$('#adjustments').hidden=!$('#adjustments').hidden;b.setAttribute('aria-expanded',String(!$('#adjustments').hidden));break;
 case 'generate':await generate();break;
 case 'cancel':b.disabled=true;try{await api('jobs/'+state.job.id,{method:'DELETE'})}finally{b.disabled=false}break;
 case 'dismiss':pause();dismiss();break;
 }
 }catch(err){toast(err.message)}
});
changeMode('tts');route();renderCollections();refresh().catch(()=>{updateHealth();toast('Open PaperMic from its local launcher to connect.')});
setInterval(async()=>{if(!state.health?.cover||!state.health?.tts){try{state.health=await api('health');updateHealth()}catch{}}},12000);
