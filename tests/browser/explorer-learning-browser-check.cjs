const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
const { createServer } = require('../../server.cjs');
const E = require('../../dist/engine'), Learning = require('../../dist/learning-state'), Library = require('../../dist/library');
const TZ='Asia/Ho_Chi_Minh';process.env.TZ=TZ;
const NOW=new Date(2026,10,30,12).getTime(),KEY='tram-on-tap-v1',LIB='tram-on-tap-library-v2',BOOK='tram-on-tap-bookmarks-v1';
function fixture(){
  const injection='<img src=x onerror="window.__injected=1">';
  const subject={id:'explore',name:'Tra cứu '+injection,chapters:[{id:1,title:'Chương dài '+injection},{id:2,title:'Hai'}]};
  const other={id:'other',name:'Môn khác',chapters:[{id:1,title:'Một'}]};
  const questions=Array.from({length:60},(_,i)=>({id:'eq'+i,subjectId:subject.id,chapter:i===59?2:1,question:'Kiến thức '+i+' '+injection,options:['A '+injection,'B','C','D'],answer:0,explanation:'Giải thích '+injection,source:'Tài liệu'}));
  const library={version:2,subjects:[subject,other],questions:[...questions,{...questions[0],id:'foreign',subjectId:'other'}],exams:[]};Library.validate(library);
  let learning=Learning.empty(),history=[],seed=1;
  function add(i,time,result='correct'){
    const q=questions[i],a=E.makeAttempt([q],{seed:seed++,mode:'practice',chapter:q.chapter,now:time-60000,subjectId:subject.id,subjectName:subject.name,chapters:subject.chapters});
    a.status='done';a.finishedAt=time;if(result!=='blank')a.answers[q.id]=result==='correct'?0:1;
    history.unshift(a);learning=Learning.applyAttempt(learning,a);
  }
  add(0,NOW-86400000);add(1,NOW-86400000,'wrong');add(2,NOW-86400000,'blank');add(3,NOW-86400000);add(3,NOW-1000,'blank');
  for(let i=0;i<65;i++)add(4,NOW-700000+i*1000);
  learning.records.find(r=>r.id==='eq0').dueAt=NOW;learning.records.find(r=>r.id==='eq4').dueAt=NOW+86400000;
  return {library,state:{subjectId:subject.id,active:null,history:history.slice(0,50),learning,reviewId:null},bookmarks:{explore:Array.from({length:26},(_,i)=>'eq'+i)}};
}
async function main(){
  const output=await fs.mkdtemp(path.join(os.tmpdir(),'tram-explorer-learning-')),dataDir=path.join(output,'server-data');await fs.mkdir(dataDir);
  const server=createServer({dataDir,staticDir:path.join(PROJECT_ROOT,'dist')});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
    console.log('Explorer screenshots: '+output);
    for(const [mode,url] of [['file',pathToFileURL(path.join(PROJECT_ROOT,'dist/index.html')).href],['server','http://127.0.0.1:'+server.address().port]]){
      const context=await browser.newContext({timezoneId:TZ,viewport:{width:1440,height:1000}});
      try{
        await context.addInitScript(now=>{const ActualDate=Date;globalThis.Date=class extends ActualDate{constructor(...args){super(...(args.length?args:[Number(sessionStorage.getItem('explore-now'))||now]));}static now(){return Number(sessionStorage.getItem('explore-now'))||now;}};},NOW);
        const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url);await page.locator('main h1').waitFor();const f=fixture();
        async function seed(state=f.state,library=f.library,bookmarks=f.bookmarks){
          await page.evaluate(async({state,library,bookmarks,mode,KEY,LIB,BOOK})=>{
            localStorage.clear();sessionStorage.clear();localStorage.setItem(KEY,JSON.stringify(state));localStorage.setItem(LIB,JSON.stringify(library));localStorage.setItem(BOOK,JSON.stringify(bookmarks));localStorage.setItem('tram-on-tap-w07-applied','1');
            if(mode==='server'){const current=await(await fetch('/api/library')).json();const r=await fetch('/api/library',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({library,expectedRevision:current.revision})});if(!r.ok)throw Error('Seed failed');}
          },{state,library,bookmarks,mode,KEY,LIB,BOOK});
          await page.goto(url+'#explorer');await page.reload();await page.locator('#explorer-form').waitFor();
        }
        const ids=()=>page.locator('[data-question-id]').evaluateAll(els=>els.map(el=>el.dataset.questionId));
        const stateBytes=()=>page.evaluate(key=>localStorage.getItem(key),KEY);
        async function filter(status='all',saved='all',chapter='',query=''){
          await page.locator('[name=query]').fill(query);await page.locator('[name=chapter]').selectOption(chapter);await page.locator('[name=learningStatus]').selectOption(status);await page.locator('[name=savedOnly]').selectOption(saved);await page.locator('#explorer-form [type=submit]').click();
        }
        await seed();const bytes=await stateBytes();
        assert.equal((await ids()).length,25);assert.equal(await page.locator('details[open]').count(),0);
        await filter('mistakes');assert.deepEqual(await ids(),['eq1','eq2','eq3']);
        await filter('due');assert.deepEqual(await ids(),['eq0','eq1','eq2','eq3']);
        await filter('upcoming');assert.deepEqual(await ids(),['eq4']);
        await filter('correct');assert.deepEqual(await ids(),['eq0','eq4']);
        await filter('unanswered');assert((await ids()).includes('eq2'));assert(!(await ids()).includes('eq3'));
        await filter('unseen');assert.equal((await ids())[0],'eq5');
        await page.locator('[data-action=explorer-page][data-page="2"]').click();assert.equal((await ids())[0],'eq30');
        assert.equal(await page.locator('[name=learningStatus]').inputValue(),'unseen');
        await filter('mistakes','saved','1','kien thuc 2');assert.deepEqual(await ids(),['eq2']);
        assert.equal(await page.locator('[name=learningStatus] option[value=due]').innerText(),'Đến hạn (1)');
        await page.locator('details summary').click();assert.equal(await page.locator('details[open]').count(),1);
        await page.locator('[data-action=bookmark-toggle]').click();assert.deepEqual(await ids(),[]);
        assert(await page.locator('.explorer-result-status').evaluate(el=>el===document.activeElement));
        assert.equal(await page.locator('[name=query]').inputValue(),'kien thuc 2');
        await page.locator('[data-action=explorer-reset]').click();assert.equal(await page.locator('[name=query]').inputValue(),'');
        assert(await page.locator('[name=query]').evaluate(el=>el===document.activeElement));
        await page.locator('details summary').first().click();await page.locator('[name=query]').fill('nháp chưa tìm');
        await page.locator('[data-action=bookmark-toggle]').first().click();assert.equal(await page.locator('[name=query]').inputValue(),'nháp chưa tìm');
        assert.equal(await page.locator('details[open]').count(),1,'Bookmark toggle preserves open explanations and pending form edits');
        await seed();await filter('all','saved');await page.locator('[data-action=explorer-page][data-page="2"]').click();assert.deepEqual(await ids(),['eq25']);
        await page.locator('[data-action=bookmark-toggle]').click();assert.equal((await ids()).length,25);assert((await page.locator('.explorer-result-status').innerText()).includes('Trang 1/1'));
        assert.equal(await stateBytes(),bytes,'Lookup and bookmark actions never mutate progress bytes');
        await filter('due');await page.goto(url+'#progress');await page.locator('.progress-page').waitFor();await page.goto(url+'#explorer');await page.locator('#explorer-form').waitFor();assert.equal(await page.locator('[name=learningStatus]').inputValue(),'due');
        await page.locator('#subject-select').selectOption('other');assert.equal(await page.locator('[name=learningStatus]').inputValue(),'all');assert.equal(await page.locator('[name=savedOnly]').inputValue(),'all');assert.deepEqual(await ids(),['foreign']);
        await seed();await filter('mistakes','saved','1','kien thuc');
        await page.goto(url+'#manage-subjects');await page.locator('[data-manage-action="select-subject"][data-id="other"]').click();await page.locator('.today-home').waitFor();
        await page.goto(url+'#explorer');await page.locator('#explorer-form').waitFor();
        assert.equal(await page.locator('[name=query]').inputValue(),'');assert.equal(await page.locator('[name=chapter]').inputValue(),'');
        assert.equal(await page.locator('[name=learningStatus]').inputValue(),'all');assert.equal(await page.locator('[name=savedOnly]').inputValue(),'all');assert.deepEqual(await ids(),['foreign'],'Management-card subject switching resets every explorer filter');
        await seed();await filter('upcoming');await page.evaluate(now=>sessionStorage.setItem('explore-now',String(now)),NOW+86400000);
        await page.locator('#explorer-form [type=submit]').click();assert.deepEqual(await ids(),[]);await filter('due');assert((await ids()).includes('eq4'));
        const edited=structuredClone(f.library);edited.questions[1].question+=' chỉnh sửa';await seed(f.state,edited);await filter('mistakes');assert.deepEqual(await ids(),['eq2','eq3']);
        const moved=structuredClone(f.library);moved.questions[1].chapter=2;moved.questions[1].source='Nguồn mới';await seed(f.state,moved);await filter('mistakes','all','2');assert.deepEqual(await ids(),['eq1']);
        await seed();await filter('mistakes');
        for(const width of [320,375,414,768,1024,1280,1440]){
          await page.setViewportSize({width,height:1000});const size=await page.evaluate(()=>({width:innerWidth,doc:document.documentElement.scrollWidth,body:document.body.scrollWidth}));assert(size.doc<=size.width&&size.body<=size.width,mode+' overflow '+JSON.stringify(size));
          if([320,1440].includes(width))await page.screenshot({path:path.join(output,mode+'-'+width+'.png'),fullPage:true});
        }
        await page.locator('[name=query]').focus();for(let i=0;i<3;i++)await page.keyboard.press('Tab');assert(await page.locator('[name=savedOnly]').evaluate(el=>el===document.activeElement));
        await seed({...f.state,learning:{invalid:true}});assert.equal(await page.locator('[name=learningStatus]').isDisabled(),true);assert.equal(await page.locator('.explorer-learning').count(),0);await page.locator('.progress-save-warning').waitFor();
        const corrupt=await stateBytes();await page.locator('[name=query]').fill('kien thuc 1');await page.locator('#explorer-form [type=submit]').click();assert((await ids()).length>0);assert.equal(await stateBytes(),corrupt);
        assert.equal(await page.evaluate(()=>window.__injected||0),0);assert.deepEqual(errors,[]);
        console.log('PASS '+mode+': learning status intersections/counts, bookmark removal and page clamp, focus/drafts/open answers, read-only progress, subject/content isolation, current-clock refresh, corrupt fallback and 320–1440.');
      }finally{await context.close();}
    }
  }finally{try{if(browser)await browser.close();}finally{await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
