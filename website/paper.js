const $=q=>document.querySelector(q)
const scripts={
  te:['Telugu','వాన ఆగింది. కిటికీ తెరిస్తే తడి నేల వాసన గదంతా నిండింది.'],
  ta:['Tamil','மழை நின்றது. ஜன்னலைத் திறந்ததும் ஈர மண்ணின் வாசனை அறை முழுவதும் பரவியது.'],
  ml:['Malayalam','മഴ നിന്നു. ജനൽ തുറന്നപ്പോൾ നനഞ്ഞ മണ്ണിന്റെ മണം മുറിയാകെ നിറഞ്ഞു.']
}
let timer
document.querySelectorAll('[data-lang]').forEach(btn=>btn.onclick=()=>{
  const lang=btn.dataset.lang
  document.querySelectorAll('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',String(btn===b)))
  $('#language').textContent=scripts[lang][0]
  $('#phrase').lang=lang
  $('#phrase').textContent=scripts[lang][1]
  $('#copyText span').textContent='Copy script'
})
$('#copyText').onclick=async()=>{
  clearTimeout(timer)
  try{
    await navigator.clipboard.writeText($('#phrase').textContent)
    $('#copyText span').textContent='Copied!'
  }catch{
    const r=document.createRange()
    r.selectNodeContents($('#phrase'))
    getSelection().removeAllRanges()
    getSelection().addRange(r)
    $('#copyText span').textContent='Select Copy to save'
  }
  timer=setTimeout(()=>$('#copyText span').textContent='Copy script',2500)
}
const toggle=$('#toggle')
const menu=open=>{
  toggle.setAttribute('aria-expanded',String(open))
  $('#menu').classList.toggle('open',open)
}
toggle.onclick=()=>menu(toggle.getAttribute('aria-expanded')!=='true')
document.addEventListener('click',e=>{if(!toggle.contains(e.target))menu(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)})
$('#expand').onclick=e=>{
  if($('dialog').showModal){e.preventDefault();$('dialog').showModal()}
}
$('dialog').onclick=e=>{if(e.target.tagName!=='IMG')$('dialog').close()}
$('a[href="#install"]').onclick=()=>$('#install').open=true
