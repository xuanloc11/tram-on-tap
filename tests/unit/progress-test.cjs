const assert = require('node:assert/strict');
const P = require('../../dist/progress');
const subject = { id: 's', name: '<subject>', chapters: [{id:1,title:'<chapter>'},{id:2,title:'Empty'}] };
const bank = [1,2,3].map(id => ({ id:String(id),subjectId:'s',chapter:1,question:'Q'+id,options:['A','B','C','D'],answer:0 }));
function attempt(time, answers) { return {status:'done',subjectId:'s',finishedAt:time,questions:bank.map(q=>({id:q.id})),questionSnapshots:structuredClone(bank),answers}; }
const old = attempt(1,{'1':1,'2':0}), recent = attempt(2,{'1':0,'2':1});
const result = P.summarize({bank,history:[old,recent,{...old,subjectId:'other'}],subject});
assert.equal(result.answered,2); assert.equal(result.wrong,2); assert.equal(result.correct,1); assert.equal(result.accuracy,33); assert.equal(result.attempts,2); assert.equal(result.chapters[1].accuracy,null);
const changed = structuredClone(bank); changed[0].question='Changed';
assert.equal(P.summarize({bank:changed,history:[recent],subject}).answered,1);
assert.equal(P.summarize({bank:[],history:[],subject}).coverage,0);
const esc = s => String(s).replaceAll('<','&lt;').replaceAll('>','&gt;');
const html = P.render({bank,history:[recent],subject,esc});
assert(html.includes('&lt;chapter&gt;')); assert(!html.includes('<chapter>')); assert(html.includes('data-action="unseen"'));
console.log('PASS progress: unique current-content coverage, latest answers, subject isolation, empty chapters and escaped rendering.');
