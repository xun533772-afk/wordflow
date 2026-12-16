'use strict';
function compareSpeech(target,heard,confidence){
  const words=s=>s.toLowerCase().replace(/[’']/g,'').match(/[a-z0-9]+/g)||[];
  const a=words(target),b=words(heard),n=a.length,m=b.length;
  const d=Array.from({length:n+1},(_,i)=>Array.from({length:m+1},(_,j)=>i+j));
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
  const diff=[];
  for(let i=n,j=m;i||j;){
    if(i&&j&&d[i][j]===d[i-1][j-1]+Number(a[i-1]!==b[j-1])){
      diff.unshift({text:a[i-1],type:a[i-1]===b[j-1]?'match':'replace',actual:b[j-1]});i--;j--;
    }else if(i&&d[i][j]===d[i-1][j]+1)diff.unshift({text:a[--i],type:'missing'});
    else diff.unshift({text:b[--j],type:'extra'});
  }
  const similarity=1-d[n][m]/Math.max(n,m,1);
  const weighted=Number.isFinite(confidence)&&confidence>0&&confidence<=1;
  const score=Math.round(100*similarity*(weighted ? .85+.15*confidence : 1));
  return {score,diff,similarity,weighted};
}
let capture=null,stream=null,recordUrl='',practiceToken=0,recordLimit;
function stopTracks(){stream?.getTracks().forEach(track=>track.stop());stream=null;clearTimeout(recordLimit)}
function mic(active,message){$('recordButton').classList.toggle('recording',active);$('recordButton').setAttribute('aria-label',active?'停止录音':'开始跟读');$('recordStatus').textContent=message;}
function endPractice(){
  practiceToken++;const prev=recognition;recognition=null;prev?.abort();
  if(capture?.state==='recording')capture.stop();capture=null;stopTracks();
  if(recordUrl)URL.revokeObjectURL(recordUrl);recordUrl='';
  $('playback').removeAttribute('src');$('playback').hidden=$('selfGrade').hidden=true;
  $('recognitionResult').replaceChildren();mic(false,'点击开始跟读');$('recordButton').disabled=false;
}
function selfMode(reason){mic(false,reason);$('selfGrade').hidden=false;}
async function recordLocal(){
  endPractice();window.speechSynthesis?.cancel();const token=practiceToken;
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return selfMode('当前浏览器无法录音，请听示范后跟读并自评。');
  $('recordButton').disabled=true;mic(false,'等待麦克风授权…');
  try{
    const input=await navigator.mediaDevices.getUserMedia({audio:true});
    if(token!==practiceToken){input.getTracks().forEach(t=>t.stop());return;}
    stream=input;const recorder=capture=new MediaRecorder(input),parts=[];
    recorder.ondataavailable=e=>{if(e.data?.size)parts.push(e.data)};
    recorder.onstop=()=>{
      if(token!==practiceToken)return;stopTracks();capture=null;
      if(!parts.length)return selfMode('没有录到声音，可重试或自评。');
      recordUrl=URL.createObjectURL(new Blob(parts,{type:recorder.mimeType||parts[0].type}));
      $('playback').src=recordUrl;$('playback').hidden=false;selfMode('回放录音，对照示范后给自己打分。');
    };
    recorder.onerror=()=>{if(token===practiceToken){stopTracks();selfMode('录音中断，可重试或自评。')}};
    recorder.start();mic(true,'正在录音，读完点击麦克风停止');recordLimit=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},60000);
  }catch{if(token===practiceToken){stopTracks();selfMode('无法访问麦克风，请检查权限，或跟读后自评。')}}
  finally{if(token===practiceToken)$('recordButton').disabled=false;}
}
function saveSpeaking(points,mode){
 if(!storePractice({},{kind:'speak',word:phrasePool[phraseIndex].text,score:points/100,mode}))return false;
 complete('speaking');return true;
}
function gradeSpeech(result){
 const {score,diff,weighted,similarity}=compareSpeech(phrasePool[phraseIndex].text,result.transcript,result.confidence);
 const box=$('recognitionResult');box.replaceChildren();
 const label=document.createElement('strong');label.textContent=`跟读 ${score} 分`;box.append(label);
 const line=document.createElement('span');line.className='diff-line';
 for(const part of diff){const tag=document.createElement('span');tag.className='speech-'+part.type;
 tag.textContent=part.text+({match:'',missing:'（漏读）',replace:`（读成 ${part.actual}）`,extra:'（多读）'})[part.type];line.append(tag,' ')}
 const details=document.createElement('small');details.textContent=`听到你说 “${result.transcript}” · 文本匹配 ${Math.round(similarity*100)}%`+(weighted?` ×（85% + 15% × 识别置信度 ${Math.round(result.confidence*100)}%）`:' · 本次仅按文本匹配计分');
 box.append(line,details);mic(false,score===100?'这句读得很准确！':'听一遍示范，再练习标记处');saveSpeaking(score,'recognition');
}
const speechApi=window.SpeechRecognition||window.webkitSpeechRecognition;
function beginSpeaking(){
 if(capture?.state==='recording'){capture.stop();return;}
 if(recognition){recognition.stop();return;}
 if(!speechApi||!navigator.onLine){recordLocal();return;}
 endPractice();window.speechSynthesis?.cancel();const token=practiceToken;
 const fallback=()=>{if(token!==practiceToken)return;recognition=null;practiceToken++;selfMode('未能识别，请切换到录音回放或跟读后自评。')};
 try{
  const current=recognition=new speechApi();current.lang=pronunciationAccent;current.interimResults=false;current.maxAlternatives=1;
  current.onstart=()=>{if(token===practiceToken)mic(true,'正在聆听，读完后稍等片刻…')};
  current.onresult=e=>{if(token!==practiceToken)return;const result=e.results?.[0]?.[0];if(!result?.transcript?.trim())return fallback();practiceToken++;recognition=null;gradeSpeech(result);};
  current.onerror=current.onend=fallback;current.start();
 }catch{fallback()}
}
$('recordButton').onclick=beginSpeaking;
$('manualRecord').onclick=()=>{if(capture?.state==='recording')capture.stop();else recordLocal();};
$('manualRecord').textContent=speechApi?'录音回放与自评':'此设备使用录音回放与自评';
for(const button of document.querySelectorAll('[data-score]'))button.onclick=()=>{
 if($('selfGrade').hidden)return;
 if(saveSpeaking(+button.dataset.score,'self')){$('selfGrade').hidden=true;mic(false,`自评 ${button.dataset.score} 分 · 已记录`);}
};
addEventListener('pagehide',endPractice);
