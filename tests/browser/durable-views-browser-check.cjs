const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
const { createServer } = require('../../server.cjs');
const E = require('../../dist/engine'), L = require('../../dist/learning-state'), Library = require('../../dist/library');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026,10,30,12).getTime(), DAY = n => new Date(2026,10,30+n).getTime();
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2';
function fixture() {
  const injection = '<img src=x onerror="window.__injected=1">';
  const subject = {id:'durable',name:'Môn '+injection,examDate:'2026-12-03',chapters:[{id:1,title:'Chương '+injection},{id:2,title:'Chương hai'}]};
  const other = {id:'other',name:'Môn khác',chapters:[{id:1,title:'Một'}]};
  const questions=Array.from({length:8},(_,i)=>({id:'dq'+i,subjectId:subject.id,chapter:i===7?2:1,question:'Câu '+i+' '+injection,options:['A '+injection,'B','C','D'],answer:0,explanation:'Giải thích',source:'Thử nghiệm'}));
  const library={version:2,subjects:[subject,other],questions:[...questions,{...questions[0],id:'other-q',subjectId:'other'}],exams:[]};
  Library.validate(library);
  let learning=L.empty(),history=[],seed=1;
  function add(q,time,result='correct'){
    const a=E.makeAttempt([q],{seed:seed++,mode:'practice',chapter:q.chapter,now:time-60000,subjectId:subject.id,subjectName:subject.name,chapters:subject.chapters});
    a.status='done';a.finishedAt=time;if(result!=='blank')a.answers[q.id]=result==='correct'?0:1;
    history.unshift(a);learning=L.applyAttempt(learning,a);
  }
  add(questions[0],DAY(-20));add(questions[1],DAY(-19),'wrong');add(questions[2],DAY(-18),'blank');
  add(questions[3],DAY(-17));add(questions[3],DAY(-16),'blank');
  for(let i=0;i<65;i++)add(questions[4],DAY(-10)+i*60000);
  // Place one existing schedule tomorrow so midnight rollover is observable.
  learning.records.find(r=>r.id==='dq0').dueAt=DAY(1);
  return {library,subject,questions,state:{active:null,history:history.slice(0,50),learning,subjectId:subject.id,reviewId:null}};
}
async function main(){
  const output=await fs.mkdtemp(path.join(os.tmpdir(),'tram-durable-views-'));
  const dataDir=path.join(output,'server-data');await fs.mkdir(dataDir);
  const server=createServer({dataDir,staticDir:path.join(PROJECT_ROOT,'dist')});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const executablePath=process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  let browser;
  try{
    browser=await chromium.launch({executablePath,headless:true});
    console.log('Durable views screenshots: '+output);
    for(const [mode,url] of [['file',pathToFileURL(path.join(PROJECT_ROOT,'dist/index.html')).href],['server','http://127.0.0.1:'+server.address().port]]){
      const context=await browser.newContext({timezoneId:TZ,viewport:{width:1440,height:1000}});
      try{
        await context.addInitScript(({now})=>{
          const ActualDate=Date;
          globalThis.Date=class extends ActualDate{constructor(...args){super(...(args.length?args:[Number(sessionStorage.getItem('views-now'))||now]));}static now(){return Number(sessionStorage.getItem('views-now'))||now;}};
        },{now:NOW});
        const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url);await page.locator('main h1').waitFor();
        const f=fixture();
        async function seed(state=f.state,library=f.library){
          await page.evaluate(async({state,library,mode,KEY,LIB})=>{
            localStorage.clear();sessionStorage.removeItem('views-now');
            localStorage.setItem(KEY,JSON.stringify(state));localStorage.setItem(LIB,JSON.stringify(library));localStorage.setItem('tram-on-tap-w07-applied','1');
            if(mode==='server'){
              const current=await(await fetch('/api/library')).json();
              const response=await fetch('/api/library',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({library,expectedRevision:current.revision})});
              if(!response.ok)throw Error('Could not seed isolated server');
            }
          },{state,library,mode,KEY,LIB});
          await page.goto(url+'#progress');await page.reload();await page.locator('.progress-page').waitFor();
        }
        const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
        async function go(route,selector){await page.goto(url+'#'+route);await page.locator(selector).first().waitFor();}
        async function metrics(){return page.locator('.progress-summary strong').allTextContents();}
        async function noOverflow(label){const v=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));assert(v.doc<=v.width&&v.body<=v.width,label+': '+JSON.stringify(v));}
        await seed();
        assert.deepEqual(await metrics(),['4/8','3','40%','50']);
        assert.equal(await page.locator('.progress-page img').count(),0);
        await go('readiness','.exam-readiness-page');
        assert.equal(await page.locator('.exam-readiness-date time').getAttribute('datetime'),'2026-12-03');
        assert.match(await page.locator('.exam-readiness-date-message').innerText(),/Còn 3 ngày/);
        assert.equal(await page.locator('.exam-readiness-metrics article').count(),4);
        assert.equal(await page.locator('.exam-readiness-chapter-list article').count(),2);
        assert.equal(await page.locator('.exam-readiness-page img').count(),0,'subject and chapter injection must remain escaped');
        await go('home','.exam-readiness-home');
        assert.match(await page.locator('.exam-readiness-home').innerText(),/Kế hoạch trước ngày thi/);
        await go('progress','.progress-page');
        const durableBytes=JSON.stringify((await state()).learning);
        await page.reload();await page.locator('.progress-page').waitFor();assert.deepEqual(await metrics(),['4/8','3','40%','50']);
        // The visible count and actual practice pool must match, including an answered-then-blank question.
        await page.locator('.progress-chapter [data-action="mistakes"]').first().click();await page.locator('#question-title').waitFor();
        assert.deepEqual((await state()).active.questions.map(q=>q.id).sort(),['dq1','dq2','dq3']);
        assert.equal(JSON.stringify((await state()).learning),durableBytes,'Starting a draft must not alter durable learning');
        await go('progress','.progress-page');
        await page.locator('.progress-chapter [data-action="unseen"]').first().click();await page.locator('#confirm-dialog[open]').waitFor();
        await page.keyboard.press('Escape');await page.locator('#confirm-dialog').waitFor({state:'hidden'});
        assert.deepEqual((await state()).active.questions.map(q=>q.id).sort(),['dq1','dq2','dq3']);
        await go('exam','#question-title');
        let active=(await state()).active;
        for(let i=0;i<active.questions.length;i++){
          await page.locator('[data-action="jump"][data-index="'+i+'"]').click();await page.locator('input[name="answer"][value="0"]').check();
        }
        await page.locator('[data-action="submit"]').first().click();await page.locator('#confirm-dialog[open]').waitFor();await page.locator('#confirm-dialog button[value="submit"]').click();await page.locator('.score-circle strong').waitFor();
        assert.equal(await page.locator('.score-circle strong').innerText(),'10.0');
        await go('progress','.progress-page');assert.deepEqual(await metrics(),['5/8','0','100%','50']);
        await go('result','.score-circle');await page.locator('[data-action="retry"]').click();await page.waitForURL(u=>u.hash==='#chapters');
        await seed();
        await page.locator('.progress-chapter [data-action="unseen"]').first().click();await page.locator('#question-title').waitFor();
        assert.deepEqual((await state()).active.questions.map(q=>q.id).sort(),['dq2','dq5','dq6']);
        await go('home','.study-plan');assert.match(await page.locator('.study-plan').innerText(),/3 câu sai hoặc bỏ trống/);
        await go('chapters','.chapter-list');assert.match(await page.locator('.chapter-progress').first().innerText(),/40%/);
        await page.locator('#subject-select').selectOption('other');await page.locator('.chapter-list').waitFor();assert.match(await page.locator('.chapter-progress').first().innerText(),/Chưa luyện/);
        await go('readiness','.exam-readiness-page');assert.equal(await page.locator('.exam-readiness-no-date').innerText(),'Chưa đặt ngày');
        await go('progress','.progress-page');assert.deepEqual((await metrics()).slice(0,3),['0/1','0','—']);
        await seed();
        const edited=structuredClone(f.library);edited.questions[0].question+=' mới';
        await seed(f.state,edited);assert.equal((await metrics())[0],'3/8');
        const moved=structuredClone(f.library);moved.questions[0].chapter=2;moved.questions[0].explanation='Đổi lời giải';
        await seed(f.state,moved);assert.equal((await metrics())[0],'4/8');assert.match(await page.locator('.progress-chapter').nth(1).innerText(),/1\/2 câu đã trả lời/);
        await seed();
        // Public v2 restore must refresh projections without reloading.
        const restored=structuredClone(f.state);restored.learning=L.empty();
        const payload={format:'tram-on-tap-progress',version:2,exportedAt:new Date(NOW).toISOString(),history:[],learning:restored.learning,goals:{},bookmarks:{version:1,subjects:{}}};
        await go('manage-data','[name="progress-backup"]');
        await page.locator('[name="progress-backup"]').setInputFiles({name:'progress.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});
        await page.locator('form[data-manage-form="import-progress"] button[type="submit"]').click();await page.locator('#confirm-dialog[open]').waitFor();await page.locator('#confirm-dialog button[value="submit"]').click();
        await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).learning.records.length===0,KEY);
        await go('progress','.progress-page');assert.deepEqual(await metrics(),['0/8','0','—','0']);
        await seed();await go('review','.review-forecast');
        assert.equal(await page.locator('.review-forecast-days li').count(),7);
        assert.equal(await page.locator('.review-forecast-days strong').first().innerText(),'4 câu');
        await page.evaluate(now=>sessionStorage.setItem('views-now',String(now)),DAY(1));
        await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
        await page.waitForFunction(()=>document.querySelector('.review-forecast-days time')?.dateTime==='2026-12-01');
        assert.equal(await page.locator('.review-forecast-days strong').first().innerText(),'5 câu');
        await seed();
        for(const route of ['progress','chapters','home','review','readiness']){
          await go(route,'main h1');
          for(const width of [320,375,414,768,1024,1280,1440]){
            await page.setViewportSize({width,height:1000});await noOverflow(mode+' '+route+' '+width);
            if([320,1440].includes(width))await page.screenshot({path:path.join(output,`${mode}-${route}-${width}.png`),fullPage:true});
          }
        }
        await go('progress','.progress-page');await page.locator('h1').focus();
        for(let i=0;i<30;i++){await page.keyboard.press('Tab');if(await page.locator('.progress-actions button').first().evaluate(el=>document.activeElement===el))break;}
        assert(await page.locator('.progress-actions button').first().evaluate(el=>document.activeElement===el&&getComputedStyle(el).outlineStyle!=='none'));
        const broken=JSON.stringify({...f.state,learning:{bad:true}});
        await page.evaluate(({key,broken})=>localStorage.setItem(key,broken),{key:KEY,broken});await page.reload();await page.locator('.progress-save-warning').waitFor();
        for(const route of ['home','chapters','review','progress']){await go(route,'main h1');assert.equal(await page.evaluate(key=>localStorage.getItem(key),KEY),broken);}
        assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>window.__injected||0),0);
        console.log('PASS '+mode+': durable dashboard/selector/retry, reload, correction, content/metadata, subjects, v2 restore, forecast midnight, corrupt bytes, keyboard and 320–1440.');
      }finally{await context.close();}
    }
  }finally{try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
