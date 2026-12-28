// Opens the real portal on phone and desktop, as Cinema Manager and IT, with a pretend Google Sheet. Run: node tests/portal.test.js
const {chromium}=require('playwright');const M=require('./mock');const fs=require('fs'),path=require('path'),http=require('http');
const R=path.join(__dirname,'..');const url='https://script.google.com/macros/s/TEST/exec';
const srv=http.createServer((q,s)=>{let f=path.join(R,decodeURIComponent(q.url.split('?')[0]));if(f.endsWith('/'))f+='index.html';if(!f.startsWith(R)||!fs.existsSync(f)){s.writeHead(404);return s.end()}s.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.webp':'image/webp','.png':'image/png'}[path.extname(f)]||'application/json'});s.end(fs.readFileSync(f))}).listen(0);
// Known and not fixed yet. Remove a line here once it is fixed; anything not listed fails the test.
const KNOWN={'select-name':['#branchFilter','#lightFilter','#statusFilter','#fProjector','#fCategory','#fStatus','#kdmBranchSelect','#mvType','#mvAsset','#mvReason','#mvHallA','#mvHallB','#mvBranchFilter','#mvTypeFilter'],'color-contrast':['#fHallInfo','#fServerInfo'],'label':['#fHallInfo','#fServerInfo','#fDate','#fCost','#mvDate']};
let p=0,f=0,known=0;const t=async(n,fn)=>{let r;try{r=await fn()}catch(e){r='ERROR '+e.message.split('\n')[0]}r===true?p++:f++;console.log((r===true?'PASS ':'FAIL ')+n+(r===true?'':' -> '+JSON.stringify(r).slice(0,1500)))};
(async()=>{if(!srv.listening)await new Promise(r=>srv.once('listening',r));const base='http://localhost:'+srv.address().port;
const b=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{});const jobs=[];
for(const [name,vp] of [['phone',{width:390,height:844}],['desktop',{width:1280,height:850}]])for(const role of['manager','it'])jobs.push((async()=>{
 const m=M(R+'/Code_GitHubPages_API.gs');let offline=false;const errs=[];
 const c=await b.newContext({viewport:vp,serviceWorkers:'block'});const g=await c.newPage();g.on('pageerror',e=>errs.push(e.message));g.on('dialog',d=>d.accept());
 await c.route('**/*',r=>{const u=r.request().url();if(u.startsWith(base))return r.continue();if(u===url){if(offline)return r.abort();return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify(m.raw(r.request().postData()))})}return r.abort()});
 await g.goto(base+'/');const L=`[${name}/${role}] `;
 await g.fill('#lgUrl',url);await g.press('#lgUrl','Enter');
 await g.waitForFunction(()=>document.querySelectorAll('#lgBranch option').length>1);
 if(role==='manager'){await g.selectOption('#lgBranch','AAA');await g.click('#lgMgr')}else{await g.evaluate(()=>showLogin('pass'));await g.fill('#lgPass','test-pass-123');await g.click('#lgBtn')}
 await g.waitForFunction(()=>typeof state!=='undefined'&&state.screens.length>0);await g.waitForTimeout(400);
 await t(L+'signs in and loads the right halls',async()=>{const n=await g.evaluate(()=>state.screens.length);return n===(role==='manager'?3:6)||n});
 const tabs=role==='it'?['dashboard','registry','maintenance','logs','kdm','movement','tickets']:['dashboard','registry','maintenance','logs','tickets'];
 const wide=[],ax={};
 for(const th of['light','dark'])for(const tab of tabs){await g.evaluate(([x,h])=>{setTheme(h);switchTab(x)},[tab,th]);await g.waitForTimeout(350);
  const w=await g.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(w>1)wide.push(tab+':'+w);
  await g.addScriptTag({path:require.resolve('axe-core/axe.min.js')});const v=await g.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa']}).then(r=>r.violations.map(v=>[v.id,v.impact,v.nodes.map(n=>n.target.join(' '))])));
  v.forEach(([i,im,n])=>{ax[i]=ax[i]||{im,n:new Set()};n.forEach(x=>ax[i].n.add(x))})}
 await t(L+'no sideways scrolling on any tab',()=>wide.length===0||wide);
 const fresh=Object.entries(ax).flatMap(([k,v])=>[...v.n].filter(x=>!(KNOWN[k]||[]).includes(x)).map(x=>k+': '+x));
 known=Math.max(known,Object.values(ax).reduce((a,v)=>a+v.n.size,0)-fresh.length);
 await t(L+'no new accessibility problems (WCAG A/AA)',()=>fresh.length===0||fresh);
 await t(L+'service record reaches the sheet',async()=>{await g.evaluate(()=>switchTab('maintenance'));await g.selectOption('#fProjector','PRJ-AAA-H01');await g.fill('#fHours','5150');await g.fill('#fTech','Tester');await g.evaluate(()=>document.getElementById('mntForm').requestSubmit());await g.waitForTimeout(700);return m.T.Logs.last()===2&&m.row('PRJ-AAA-H01').runtimeHrs===5150||{rows:m.T.Logs.last(),h:m.row('PRJ-AAA-H01').runtimeHrs}});
 await t(L+'offline record is kept and sent later, once',async()=>{offline=true;await g.evaluate(()=>switchTab('maintenance'));await g.selectOption('#fProjector','PRJ-AAA-H03');await g.fill('#fHours','5400');await g.fill('#fTech','Tester');await g.evaluate(()=>document.getElementById('mntForm').requestSubmit());await g.waitForTimeout(400);const a=m.T.Logs.last(),q=await g.evaluate(()=>getQueue().length);offline=false;await g.evaluate(()=>syncNow());await g.waitForTimeout(800);return a===2&&q===1&&m.T.Logs.last()===3||{a,q,z:m.T.Logs.last()}});
 if(role==='manager')m.call('load',{},m.admin()); // the first IT sign-in adds the new column
 await t(L+'late offline record keeps the newer hours and says so',async()=>{offline=true;await g.evaluate(()=>switchTab('maintenance'));await g.selectOption('#fProjector','PRJ-AAA-H02');await g.fill('#fHours','1830');await g.fill('#fTech','Tester');await g.evaluate(()=>document.getElementById('mntForm').requestSubmit());await g.waitForTimeout(1200);
  const day=await g.evaluate(()=>todayStr());m.call('addLog',{prjId:'PRJ-AAA-H02',runtimeHrs:0,log:{typedAt:Date.now(),date:day,prjId:'PRJ-AAA-H02',hallId:'AAA-H02',cat:'Lamp Replacement',hours:1850,tech:'T',notes:'-'}},m.mgr('AAA'));
  offline=false;await g.evaluate(()=>flushQueue());await g.waitForTimeout(600);const r={sheet:m.row('PRJ-AAA-H02').runtimeHrs,page:await g.evaluate(()=>state.screens.find(x=>x.prjId==='PRJ-AAA-H02').runtimeHrs),said:/newer lamp hours/.test(await g.textContent('#toast'))};return r.sheet===0&&r.page===0&&r.said||r});
 await t(L+'two offline records for one hall: the last one counts',async()=>{offline=true;for(const [h,c] of[['5500',''],['5510','Lamp Replacement']]){await g.evaluate(()=>switchTab('maintenance'));await g.selectOption('#fProjector','PRJ-AAA-H03');if(c)await g.selectOption('#fCategory',c);await g.fill('#fHours',h);await g.fill('#fTech','Tester');await g.evaluate(()=>document.getElementById('mntForm').requestSubmit());await g.waitForTimeout(1100)}
  const q=await g.evaluate(()=>getQueue().length);offline=false;await g.evaluate(()=>flushQueue());await g.waitForTimeout(600);const h=m.row('PRJ-AAA-H03').runtimeHrs;return q===2&&h===0||{q,h}});
 await t(L+'problem report creates a ticket',async()=>{await g.evaluate(()=>openTicket());await g.selectOption('#tkBranch','AAA').catch(()=>{});await g.selectOption('#tkHall',{index:1});await g.selectOption('#tkType',{index:1});await g.fill('#tkDesc','Test <img src=x onerror=window.HACK=1>');await g.fill('#tkName','Tester');await g.fill('#tkPhone','000');await g.evaluate(()=>{const r=document.querySelector('#ticketModal input[type=radio],input[name=tkSev]');if(r)r.click();const s=document.querySelector('select#tkSev,select#tkSeverity');if(s)s.selectedIndex=1;document.getElementById('tkName').form.requestSubmit()});await g.waitForTimeout(900);return !!m.T.Tickets&&m.T.Tickets.last()===2||{t:!!m.T.Tickets}});
 await t(L+'typed HTML is never run',async()=>{await g.evaluate(()=>{closeTicket();switchTab('tickets')});await g.waitForTimeout(300);return await g.evaluate(()=>window.HACK===undefined)});
 if(role==='it'){await t(L+'KDM PDF downloads',async()=>{await g.evaluate(()=>switchTab('kdm'));const [d]=await Promise.all([g.waitForEvent('download',{timeout:9000}),g.evaluate(()=>downloadBranchKdmPDF())]);return /pdf$/.test(d.suggestedFilename())||d.suggestedFilename()})}
 await t(L+'no script errors during the run',()=>errs.length===0||errs);
 await g.evaluate(()=>{setTheme('light');switchTab('dashboard')});await g.waitForTimeout(300);await c.close()})());
await Promise.all(jobs);await b.close();srv.close();console.log(p+' passed, '+f+' failed'+(known?', '+known+' known accessibility problems still open (KNOWN list)':''));process.exit(f?1:0)})();
