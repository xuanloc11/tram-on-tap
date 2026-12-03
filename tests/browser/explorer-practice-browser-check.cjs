const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('../helpers/browser-runtime.cjs'),{createServer}=require('../../server.cjs');
const E=require('../../dist/engine'),Learning=require('../../dist/learning-state'),Library=require('../../dist/library');
const TZ='Asia/Ho_Chi_Minh';process.env.TZ=TZ;
const NOW=new Date(2026,10,30,12).getTime(),KEY='tram-on-tap-v1',LIB='tram-on-tap-library-v2',BOOK='tram-on-tap-bookmarks-v1';
function fixture(){
  const injection='<img src=x onerror="window.__injected=1">';
  const subject={id:'explore',name:'Môn '+injection,chapters:[{id:1,title:'Chương '+injection},{id:2,title:'Hai'}]};
  const other={id:'other',name:'Môn khác',chapters:[{id:1,title:'Một'}]};
  const questions=Array.from({length:60},(_,i)=>({id:'pq'+i,subjectId:subject.id,chapter:i===59?2:1,question:'Kiến thức '+i+' '+injection,options:['A '+injection,'B','C','D'],answer:0,explanation:'Giải thích '+injection,source:'Tài liệu'}));
  const library={version:2,subjects:[subject,other],questions:[...questions,{...questions[0],id:'foreign',subjectId:'other'}],exams:[]};Library.validate(library);
  let learning=Learning.empty(),history=[],seed=1;
  function add(i,result='correct'){
    const q=questions[i],a=E.makeAttempt([q],{seed:seed++,mode:'practice',chapter:q.chapter,now:NOW-90000000+seed*1000,subjectId:subject.id,subjectName:subject.name,chapters:subject.chapters});
    a.status='done';a.finishedAt=a.startedAt+60000;if(result!=='blank')a.answers[q.id]=result==='correct'?0:1;
    learning=Learning.applyAttempt(learning,a);history.unshift(a);
  }
  add(0);add(1,'wrong');add(2,'blank');add(3);add(3,'blank');for(let i=0;i<65;i++)add(4);
  learning.records.find(r=>r.id==='pq4').dueAt=NOW+86400000;
  return {library,state:{subjectId:subject.id,active:null,history:history.slice(0,50),learning,reviewId:null},bookmarks:{explore:['pq1','pq2','pq3','pq59']}};
}
async function main(){
  const output=await fs.mkdtemp(path.join(os.tmpdir(),'tram-explorer-practice-')),dataDir=path.join(output,'server-data');await fs.mkdir(dataDir);
  const server=createServer({dataDir,staticDir:path.join(PROJECT_ROOT,'dist')});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});console.log('Explorer practice screenshots: '+output);
    for(const [mode,url] of [['file',pathToFileURL(path.join(PROJECT_ROOT,'dist/index.html')).href],['server','http://127.0.0.1:'+server.address().port]]){
      const context=await browser.newContext({timezoneId:TZ,viewport:{width:1440,height:1000}});
      try{
        await context.addInitScript(now=>{const ActualDate=Date;globalThis.Date=class extends ActualDate{constructor(...args){super(...(args.length?args:[Number(sessionStorage.getItem('practice-now'))||now]));}static now(){return Number(sessionStorage.getItem('practice-now'))||now;}};},NOW);
        const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url);await page.locator('main h1').waitFor();const f=fixture();
        const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),KEY);
        const bytes=()=>page.evaluate(key=>localStorage.getItem(key),KEY);
        async function seed(saved=f.state,library=f.library){
          await page.evaluate(async({saved,library,bookmarks,mode,KEY,LIB,BOOK})=>{
            if(window.__setItem){Storage.prototype.setItem=window.__setItem;delete window.__setItem;}
            localStorage.clear();sessionStorage.clear();localStorage.setItem(KEY,JSON.stringify(saved));localStorage.setItem(LIB,JSON.stringify(library));localStorage.setItem(BOOK,JSON.stringify(bookmarks));localStorage.setItem('tram-on-tap-w07-applied','1');
            if(mode==='server'){const current=await(await fetch('/api/library')).json();const response=await fetch('/api/library',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({library,expectedRevision:current.revision})});if(!response.ok)throw Error('Seed failed');}
          },{saved,library,bookmarks:f.bookmarks,mode,KEY,LIB,BOOK});
          await page.goto(url+'#explorer');await page.reload();await page.locator('#explorer-form').waitFor();
        }
        async function filter(status='all',saved='all',chapter='',query=''){
          await page.locator('[name=query]').fill(query);await page.locator('[name=chapter]').selectOption(chapter);await page.locator('[name=learningStatus]').selectOption(status);await page.locator('[name=savedOnly]').selectOption(saved);await page.locator('#explorer-form [type=submit]').click();
        }
        const launch=chapter=>page.locator('[data-action=explorer-practice][data-chapter="'+chapter+'"]').click();
        async function complete(){await page.locator('[data-action=submit]').first().click();await page.locator('#confirm-dialog[open]').waitFor();await page.locator('#confirm-dialog [value=submit]').click();}
        async function answerAll(){const a=(await state()).active;for(let i=0;i<a.questions.length;i++){await page.locator('[data-action=jump][data-index="'+i+'"]').click();if(a.answers[a.questions[i].id]===undefined)await page.locator('input[name=answer][value="0"]').check();}}
        async function blockWrites(){await page.evaluate(key=>{window.__setItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('Test quota','QuotaExceededError');return window.__setItem.call(this,k,v);};},KEY);}
        async function allowWrites(){await page.evaluate(()=>{Storage.prototype.setItem=window.__setItem;delete window.__setItem;});}
        await seed();const oldLearning=JSON.stringify((await state()).learning),oldHistory=JSON.stringify((await state()).history);
        await filter('unseen');await page.locator('[data-action=explorer-page][data-page="2"]').click();await page.locator('[data-action=explorer-page][data-page="3"]').click();
        assert((await page.locator('[data-action=explorer-practice][data-chapter="1"]').innerText()).includes('12/54'));
        await page.locator('[name=query]').fill('pending filter must not apply');await launch(1);await page.locator('#question-title').waitFor();
        let a=(await state()).active;assert.equal(a.mode,'practice');assert.equal(a.practiceKind,'explorer');assert.equal(a.questions.length,12);assert(a.questions.every(q=>Number(q.id.slice(2))>=5&&q.id!=='pq59'));
        assert.deepEqual(a.explorerFilters,{query:'',chapter:'',learningStatus:'unseen',savedOnly:false});assert.equal(JSON.stringify((await state()).learning),oldLearning);assert.equal(JSON.stringify((await state()).history),oldHistory);
        await page.locator('input[name=answer][value="0"]').check();await page.locator('[data-action=flag]').click();const draft=(await state()).active;
        await page.reload();await page.locator('#question-title').waitFor();assert.deepEqual((await state()).active,draft);
        await page.locator('[data-action=explorer-return]').click();await page.locator('#explorer-form').waitFor();assert.equal(await page.locator('[name=learningStatus]').inputValue(),'unseen');
        await filter('all','all','2');const beforeCancel=await bytes();await launch(2);await page.locator('#confirm-dialog[open]').waitFor();await page.keyboard.press('Escape');assert.equal(await bytes(),beforeCancel);
        await blockWrites();await launch(2);await page.locator('#confirm-dialog [value=submit]').click();assert.equal(await bytes(),beforeCancel);assert((await page.locator('#toast').innerText()).includes('Bài cũ'));await allowWrites();
        await filter('upcoming');await launch(1);await page.locator('#confirm-dialog[open]').waitFor();await page.evaluate(now=>sessionStorage.setItem('practice-now',String(now)),NOW+2*86400000);await page.locator('#confirm-dialog [value=submit]').click();await page.locator('#explorer-form').waitFor();assert.equal((await state()).active.id,draft.id,'Re-evaluate the current pool after replacement confirmation; empty keeps the old draft');
        await page.goto(url+'#exam');await page.locator('#question-title').waitFor();await answerAll();assert.equal(JSON.stringify((await state()).learning),oldLearning);
        const beforeFailure=await bytes();await blockWrites();await complete();await page.locator('.progress-save-warning').waitFor();assert.equal(await bytes(),beforeFailure);await allowWrites();await complete();await page.locator('.explorer-practice-result').waitFor();
        const done=(await state()).active;assert.equal(done.status,'done');assert.equal(E.grade(done,[]).score,10);assert.notEqual(JSON.stringify((await state()).learning),oldLearning);
        await page.reload();await page.locator('.explorer-practice-result').waitFor();await page.locator('[data-action=explorer-return]').click();await page.locator('#explorer-form').waitFor();assert.equal(await page.locator('[name=learningStatus]').inputValue(),'unseen');
        // A historical retry uses its own saved filters, not whatever is currently in the explorer.
        await filter('correct','saved','2','does not match');await page.goto(url+'#history');await page.locator('[data-action=review][data-id="'+done.id+'"]').click();await page.locator('[data-action=retry]').click();await page.locator('#question-title').waitFor();a=(await state()).active;assert.equal(a.explorerFilters.learningStatus,'unseen');assert.equal(a.chapter,1);assert(!a.questions.some(q=>done.questions.some(old=>old.id===q.id)));
        await seed();await filter('mistakes','saved','1','kien thuc');await launch(1);await page.locator('#question-title').waitFor();assert.deepEqual((await state()).active.questions.map(q=>q.id).sort(),['pq1','pq2','pq3']);await answerAll();await complete();await page.locator('.explorer-practice-result').waitFor();const corrected=(await state()).active;await page.locator('[data-action=retry]').click();await page.locator('#explorer-form').waitFor();assert.equal((await state()).active.id,corrected.id);assert.equal(await page.locator('[data-action=explorer-practice]').count(),0);
        await seed();await filter('all','saved','2');await launch(2);await page.locator('#question-title').waitFor();await page.locator('.question-top [data-action=bookmark-toggle]').click();await answerAll();await complete();await page.locator('.explorer-practice-result').waitFor();await page.locator('[data-action=retry]').click();await page.locator('#explorer-form').waitFor();assert.equal(await page.locator('[data-action=explorer-practice]').count(),0,'Retry uses current bookmarks');
        const invalid={...f.state,active:null,history:[{...corrected,explorerFilters:{learningStatus:'all'}}],reviewId:corrected.id};await seed(invalid);await page.goto(url+'#result');await page.locator('.explorer-practice-result').waitFor();const beforeInvalid=await bytes();await page.locator('[data-action=retry]').click();assert.equal(await bytes(),beforeInvalid);assert((await page.locator('#toast').innerText()).includes('Bộ lọc'));assert.equal(page.url(),new URL(url+'#result').href);
        for(const marker of [undefined,null,'mistakes','unknown']) {
          const malformed={...corrected,practiceKind:marker};if(marker===undefined)delete malformed.practiceKind;
          await seed({...f.state,active:null,history:[malformed],reviewId:corrected.id});await page.goto(url+'#result');await page.locator('[data-action=retry]').waitFor();
          const before=await bytes();await page.locator('[data-action=retry]').click();assert.equal(await bytes(),before);assert.equal(page.url(),new URL(url+'#result').href);assert((await page.locator('#toast').innerText()).includes('Bộ lọc'),'Inconsistent marker must not fall back to whole-chapter practice');
        }
        await seed();await filter('all','saved');
        for(const width of [320,375,414,768,1024,1280,1440]){
          await page.setViewportSize({width,height:1000});const v=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));assert(v.doc<=v.width&&v.body<=v.width,'Explorer practice overflow '+JSON.stringify(v));if([320,1440].includes(width))await page.screenshot({path:path.join(output,mode+'-explorer-'+width+'.png'),fullPage:true});
        }
        await page.locator('[data-action=explorer-practice]').first().focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');assert(await page.locator('[data-action=explorer-practice]').first().evaluate(el=>el===document.activeElement&&getComputedStyle(el).outlineStyle!=='none'));await page.keyboard.press('Enter');await page.locator('#question-title').waitFor();
        for(const width of [320,1440]){await page.setViewportSize({width,height:1000});await page.screenshot({path:path.join(output,mode+'-practice-'+width+'.png'),fullPage:true});const overflow=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,items:[...document.querySelectorAll('main *')].filter(el=>el.getBoundingClientRect().right>innerWidth).map(el=>({tag:el.tagName,cls:el.className,right:el.getBoundingClientRect().right})).slice(0,12)}));assert(overflow.doc<=overflow.width,JSON.stringify(overflow));}
        await seed({...f.state,learning:{invalid:true}});assert.equal(await page.locator('[data-action=explorer-practice]').count(),0);const corrupt=await bytes();assert.equal(await page.locator('.explorer-practice button').isDisabled(),true);assert.equal(await bytes(),corrupt);
        assert.equal(await page.evaluate(()=>window.__injected||0),0);assert.deepEqual(errors,[]);
        console.log('PASS '+mode+': full filtered pools/cap, pending-vs-applied filters, atomic start/replace/cancel, confirmation-time recheck, answer/flag/reload, failed completion recovery, historical fresh retry, corrected/removed bookmark empty pools, invalid metadata guard, corrupt bytes, keyboard and responsive views.');
      }finally{await context.close();}
    }
  }finally{try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
