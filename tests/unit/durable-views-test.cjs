const assert = require('node:assert/strict');
const E = require('../../dist/engine');
const L = require('../../dist/learning-state');
const V = require('../../dist/learning-view');
const P = require('../../dist/progress');
const Plan = require('../../dist/study-plan');
const S = require('../../dist/review-schedule');
const UI = require('../../dist/review-schedule-view');
const subject = { id: 's', name: '<Môn>', chapters: [{ id: 1, title: '<Chương>' }, { id: 2, title: 'Hai' }] };
const bank = Array.from({ length: 8 }, (_, i) => ({ id: 'q'+i, subjectId: 's', chapter: 1, question: 'Câu '+i, options: ['A','B','C','D'], answer: 0 }));
const now = new Date(2026, 10, 30, 12).getTime(), day = n => new Date(2026, 10, 30+n).getTime();
let seed = 1;
function done(q, time, result = 'correct', course = subject) {
  const a = E.makeAttempt([q], { seed: seed++, mode: 'practice', chapter: q.chapter, now: time-60000, subjectId: course.id, subjectName: course.name, chapters: course.chapters });
  a.status = 'done'; a.finishedAt = time;
  if (result !== 'blank') a.answers[q.id] = result === 'correct' ? q.answer : (q.answer+1)%4;
  return a;
}
let learning = L.empty(), history = [];
function add(q, time, result) { const a = done(q,time,result); history.unshift(a); learning = L.applyAttempt(learning,a); return a; }
add(bank[0],day(-20));
add(bank[1],day(-19),'wrong');
add(bank[2],day(-18),'blank');
add(bank[3],day(-17)); add(bank[3],day(-16),'blank');
for(let i=0;i<65;i++) add(bank[4],day(-15)+i*60000);
history = history.slice(0,50);
const context = { bank, subject, learning, history, now }, before = JSON.stringify(context);
const data = P.summarize(context);
assert.equal(data.answered,4); assert.equal(data.unseen,4); assert.equal(data.wrong,3); assert.equal(data.correct,2); assert.equal(data.accuracy,40); assert.equal(data.attempts,50);
assert.deepEqual(V.selectQuestions(context,'unseen').map(q=>q.id), ['q2','q5','q6','q7']);
assert.deepEqual(V.selectQuestions(context,'mistakes',1).map(q=>q.id), ['q1','q2','q3']);
assert.equal(V.selectQuestions(context,'mistakes',2).length,0);
assert.equal(Plan.recommend(context)[0].wrong,3);
assert.equal(P.summarize({bank,subject,history,now}).answered,1,'Legacy caller still uses retained history');
const blankRow=V.project(context).find(r=>r.question.id==='q2'); assert(blankRow.reviewed && !blankRow.answered);
assert.equal(S.summarize(context).unseen,3,'Schedule counts never reviewed; blank-only is already reviewed');
assert.equal(JSON.stringify(context),before,'All views are read-only');
const detached=V.project(context); detached[0].record.counters.correct=900; assert.equal(L.get(learning,'s',bank[0]).counters.correct,1);
let corrected=L.applyAttempt(learning,done(bank[1],now));
assert.equal(V.selectQuestions({...context,learning:corrected},'mistakes').some(q=>q.id==='q1'),false);
assert.equal(P.summarize({...context,learning:corrected}).correct,3);
for(const change of [q=>q.question+=' mới',q=>q.options[0]+=' mới',q=>q.answer=1,q=>q.id+='-new']){
  const edited=structuredClone(bank);change(edited[0]);
  assert.equal(P.summarize({...context,bank:edited}).answered,3,'Content edits start new progress');
}
const moved=structuredClone(bank); Object.assign(moved[0],{chapter:2,source:'new',explanation:'new'});
assert.equal(P.summarize({...context,bank:moved}).chapters[1].answered,1,'Metadata/chapter edits preserve identity');
assert.equal(P.summarize({...context,bank:bank.slice(1)}).answered,3);
const foreign={...subject,id:'other'};
assert.equal(V.project({...context,subject:foreign}).length,0);
const foreignBank=bank.map(q=>({...q,subjectId:'other'}));
assert.equal(P.summarize({...context,bank:foreignBank,subject:foreign}).answered,0);
assert.equal(P.summarize({...context,now:day(-21)}).answered,0,'Do not leak future records into past summaries');
for(const bad of [null,undefined,{}, {...learning,algorithmVersion:99}]){
  for(const fn of [V.project,P.summarize,Plan.recommend,S.forecast])assert.throws(()=>fn({...context,learning:bad}));
}
assert.throws(()=>V.project({...context,now:NaN})); assert.throws(()=>V.selectQuestions(context,'other'));
assert.throws(()=>S.forecast({...context,now:null}));
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const progressHtml=P.render({...context,esc});
assert(progressHtml.includes('&lt;Chương&gt;')&&!progressHtml.includes('<Chương>'));
assert(progressHtml.includes('câu chưa trả lời')&&progressHtml.includes('Lượt trong lịch sử còn lưu'));
assert(Plan.render(context).includes('tiến độ bền vững'));
// Imported schedules may contain arbitrary valid timestamps, including later today.
let scheduled=L.empty(); for(const q of bank) scheduled=L.applyAttempt(scheduled,done(q,day(-25)));
const times=[day(-2),now,now+1,day(1),day(3),day(6)+1,day(7),day(9)];
scheduled.records.forEach((r,i)=>r.dueAt=times[i]);
const forecastContext={...context,learning:scheduled}, f=S.forecast(forecastContext);
assert.deepEqual(f.days.map(d=>d.count),[3,1,0,1,0,0,1]);
assert.deepEqual([f.dueNow,f.laterToday,f.outside,f.inWindow,f.scheduled],[2,1,2,6,8]);
assert.equal(f.inWindow+f.outside,f.scheduled);
assert.equal(f.days[0].count,f.dueNow+f.laterToday);
const tomorrow=S.forecast({...forecastContext,now:day(1)}); assert.equal(tomorrow.days[0].count,4); assert.equal(tomorrow.days[0].startAt,day(1));
assert.equal(S.forecast({...context,learning:L.empty()}).inWindow,0);
const html=UI.render({data:S.summarize(forecastContext),forecast:f,durable:true,subject,esc});
assert(html.includes('Dự báo ôn tập 7 ngày')&&html.includes('không phải lịch sử'));
assert.equal((UI.renderForecast(f).match(/<li[ >]/g)||[]).length,7);
assert.equal(S.forecast({...context,learning:scheduled,bank:bank.slice(1)}).scheduled,7);
// Local calendar days must remain adjacent across DST, not fixed 24h offsets.
const originalTZ=process.env.TZ;
try{
  process.env.TZ='America/New_York';
  for(const [month,date,expectedHours] of [[2,8,23],[10,1,25]]){
    const clock=new Date(2026,month,date,12).getTime();
    const dst=S.forecast({...context,learning:L.empty(),now:clock});
    assert.equal((dst.days[0].endAt-dst.days[0].startAt)/3600000,expectedHours);
    for(let i=1;i<7;i++)assert.equal(dst.days[i].startAt,dst.days[i-1].endAt);
  }
  process.env.TZ='America/Santiago';
  const chileNow=new Date(2026,8,6,12).getTime(), chileDue=new Date(2026,8,7).getTime();
  const chileLearning=L.applyAttempt(L.empty(),done(bank[0],new Date(2026,8,5,12).getTime()));
  chileLearning.records[0].dueAt=chileDue;
  const chile=S.forecast({...context,learning:chileLearning,now:chileNow});
  assert.deepEqual(chile.days.map(d=>d.count),[0,1,0,0,0,0,0],'A skipped midnight must not shift subsequent calendar boundaries to 01:00');
  assert.equal(chile.days[0].endAt,chileDue); assert.equal(chile.laterToday,0);
  for(let i=1;i<7;i++)assert.equal(chile.days[i].startAt,chile.days[i-1].endAt);
}finally{if(originalTZ===undefined)delete process.env.TZ;else process.env.TZ=originalTZ;}
console.log('PASS durable views: retained-history independence, blank/answer semantics, selectors, corrections, metadata/content identity, isolation, strict validation, escaped labels, forecast reconciliation, boundaries and DST.');
