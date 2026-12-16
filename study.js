'use strict';
const reviewGrades={again:0,hard:3,known:4,easy:5};
function scheduleWord(old,rating,at=Date.now()){
  const q=reviewGrades[rating], diff=5-q, forgot=q<3;
  const ease=old.ease??2.5, reps=old.reps??old.streak??0;
  const previous=old.intervalDays||Math.max(1,Math.round((old.nextReviewAt-(old.lastReviewedAt||old.nextReviewAt))/86400000));
  const days=forgot||reps===0?1:reps===1?6:Math.min(36500,Math.max(1,Math.round(previous*ease)));
  const nextEase=Math.max(1.3,forgot?ease-.2:ease+.1-diff*(.08+diff*.02));
  const streak=forgot?0:reps+1,masteryLevel=Math.min(5,streak);
  const next=new Date(at);next.setDate(next.getDate()+days);
  return {...old,updatedAt:at,ease:Math.round(nextEase*100)/100,intervalDays:days,reps:streak,streak,
    lapses:(old.lapses||0)+Number(forgot),masteryLevel,mastery:streak>=3?'mastered':'unfamiliar',
    reviewCount:(old.reviewCount||0)+1,lastReviewedAt:at,nextReviewAt:next.getTime(),
    history:[...(old.history||[]),{rating:rating==='easy'?'known':rating,grade:q,at}]};
}
function mastered(r){return (r.masteryLevel??r.streak??0)>=3}
const wordForms=['color colour','favor favour','favorite favourite','honor honour','labor labour','behavior behaviour','neighbor neighbour','center centre','theater theatre','meter metre','liter litre','traveling travelling','traveled travelled','organization organisation','organize organise','realize realise','recognize recognise','analyze analyse','catalog catalogue','dialog dialogue','gray grey','defense defence','license licence','canceled cancelled','apologize apologise','program programme','optimize optimise','customize customise','summarize summarise','standardize standardise','prioritize prioritise','memorize memorise','emphasize emphasise'].map(pair=>pair.split(' '));
function acceptedAnswer(word,text){
 const v=text.trim().toLowerCase(), forms=[...word[0].toLowerCase().split(/\s*[\/|]\s*/),...(word[4]?.forms||[])];
 return forms.some(f=>f===v||wordForms.some(pair=>pair.includes(f)&&pair.includes(v)));
}
function practiceId(){return globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`}
// Write the exercise and its log together. All changes share the original account namespace.
function storePractice(changes,log,patch={}){
 const pref={...preferences,...patch};
 if(log)pref.logs=[...(pref.logs||[]),{id:practiceId(),createdAt:Date.now(),...log}];
 const batch={...changes,[PREF_KEY]:pref}, prior={};
 try{
   for(const k of Object.keys(batch))prior[k]=wmStorage.getItem(k);
   for(const [key,val] of Object.entries(batch))wmStorage.setItem(key,JSON.stringify(val));
 }catch{
   for(const [k,v] of Object.entries(prior))try{if(v===null)wmStorage.removeItem(k);else wmStorage.setItem(k,v)}catch{}
   alert('保存失败，请先导出备份并检查设备存储空间。');return false;
 }
 preferences=pref;
 if(batch[studyKey])studyRecords=batch[studyKey];
 if(batch['wordmoments-notes'])notes=batch['wordmoments-notes'];
 updateStudyStats();updateProgress();updateExperience();return true;
}
function recordAttempt(word,correct){
 const id=wordId(level,word),now=Date.now(),old=studyRecords[id];
 const record={id,level,word:word[0],meaning:word[1],firstLearnedAt:now,reviewCount:0,lastReviewedAt:null,
   ease:2.5,lapses:0,nextReviewAt:now,history:[],mastery:'unfamiliar',streak:0,...old,
   learnCount:(old?.learnCount||0)+Number(!learningRecorded),lastLearnedAt:now,updatedAt:now};
 if(!correct)Object.assign(record,{streak:0,reps:0,intervalDays:0,masteryLevel:0,mastery:'unfamiliar',nextReviewAt:now,lapses:(old?.lapses||0)+1});
 const wrong={...wrongWords};if(correct)delete wrong[keyFor(word)];else wrong[keyFor(word)]=true;
 if(!storePractice({[studyKey]:{...studyRecords,[id]:record},'wordmoments-wrong':wrong},{kind:'spell',word:word[0],wordId:id,score:Number(correct),createdAt:now}))return false;
 wrongWords=wrong;learningRecorded=true;sessionSave();return true;
}
function updateProgress(){
 const count=statistics().learned, goal=read('wordmoments-daily-goal',10), ring=$('progressRing');
 $('progressCount').textContent=count;ring.querySelector('small').textContent=`/ ${goal}`;
 ring.style.background=`conic-gradient(#d7e8c6 ${Math.min(1,count/goal)*360}deg,#ffffff36 0deg)`;
 ring.classList.toggle('achieved',count>=goal);
 $('progressText').textContent=count>=goal?'今日目标已完成，明天继续！':`今天再学 ${goal-count} 个新词，就能达成目标`;
}
