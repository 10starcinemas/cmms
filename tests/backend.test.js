// Checks Code_GitHubPages_API.gs against a pretend Google Sheet with made-up halls. Run: node tests/backend.test.js
const M=require('./mock');const GS=require('path').join(__dirname,'..','Code_GitHubPages_API.gs');
let p=0,f=0;const out=[];const t=(name,fn)=>{let r;try{r=fn()}catch(e){r='ERROR '+e.message}const ok=r===true;ok?p++:f++;out.push((ok?'PASS ':'FAIL ')+name+(ok?'':'  -> '+JSON.stringify(r)))};
const day=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
const log=(id,x={})=>({prjId:id,runtimeHrs:5200,log:{date:day(-1),prjId:id,hallId:id.slice(4),model:'m',cat:'Preventive (Routine PM)',hours:5200,fl:'14',temp:'40',tech:'T',notes:'n',checklist:['a'],...x.log},...x.d});
t('wrong password refused',()=>{const m=M(GS);return m.call('login',{role:'IT Administrator',password:'x'}).error==='Wrong password'});
t('locks after 5 wrong passwords',()=>{const m=M(GS);for(let i=0;i<5;i++)m.call('login',{role:'IT Administrator',password:'x'});return /Too many/.test(m.call('login',{role:'IT Administrator',password:'test-pass-123'}).error)});
t('no token cannot load',()=>M(GS).call('load',{}).auth===true);
t('forged role token refused',()=>{const m=M(GS);return m.call('load',{},m.mgr('AAA').replace(/^M/,'A')).auth===true});
t('manager sees only own cinema',()=>{const m=M(GS);const j=m.call('load',{},m.mgr('AAA'));return j.screens.length===3&&j.screens.every(s=>s.branch==='AAA')&&j.branches.length===1});
t('manager never gets KDM email/contact/movements',()=>{const m=M(GS);const j=m.call('load',{},m.mgr('AAA'));return !('kdmEmail'in j.branches[0])&&!('phone'in j.branches[0])&&j.movements.length===0});
for(const a of['swap','install','move','addScreen','updateBranch','updateTicket','updateScreen'])t('manager denied: '+a,()=>{const m=M(GS);return m.call(a,{},m.mgr('AAA')).denied===true});
t('manager may only mark Active',()=>{const m=M(GS),k=m.mgr('AAA');return m.call('editScreen',{prjId:'PRJ-AAA-H01',fields:{status:'Active'}},k).ok&&m.call('editScreen',{prjId:'PRJ-AAA-H01',fields:{status:'Active',seats:1}},k).denied});
t('service log saved and hours updated',()=>{const m=M(GS);const r=m.call('addLog',log('PRJ-AAA-H01'),m.mgr('AAA'));return r.ok&&m.row('PRJ-AAA-H01').runtimeHrs===5200});
t('same change sent twice is saved once',()=>{const m=M(GS),k=m.mgr('AAA');m.call('addLog',log('PRJ-AAA-H01'),k,'op-aaaaaaaa');const r=m.call('addLog',log('PRJ-AAA-H01'),k,'op-aaaaaaaa');return r.repeated&&m.T.Logs.last()===2});
t('repeated swap does not undo itself',()=>{const m=M(GS),k=m.admin();const d={group:'projector',a:'PRJ-AAA-H01',b:'PRJ-BBB-H01'};m.call('swap',d,k,'op-swapswap');m.call('swap',d,k,'op-swapswap');return m.row('PRJ-AAA-H01').prjSerial==='001551'});
t('future date refused',()=>{const m=M(GS);return m.call('addLog',log('PRJ-AAA-H01',{log:{date:day(5)}}),m.mgr('AAA')).ok===false});
t('swap logs two movements',()=>{const m=M(GS);m.call('swap',{group:'server',a:'PRJ-AAA-H01',b:'PRJ-BBB-H01'},m.admin());return m.T.Movements.last()===3});
t('install needs a serial',()=>{const m=M(GS);return m.call('install',{group:'projector',prjId:'PRJ-AAA-H01',unit:{}},m.admin()).ok===false});
t('duplicate hall refused',()=>{const m=M(GS);return /already/.test(m.call('addScreen',{screen:{branch:'AAA',screenNum:1,prjMake:'a',prjModel:'b',lightType:'Laser',ratedHrs:1,seats:1}},m.admin()).error)});
t('new hall gets right IDs',()=>{const m=M(GS);return m.call('addScreen',{screen:{branch:'AAA',screenNum:4,prjMake:'a',prjModel:'b',lightType:'Laser',ratedHrs:1,seats:1}},m.admin()).hallId==='AAA-H04'});
const tk={prjId:'PRJ-AAA-H02',type:'No picture',severity:'Show stopped',description:'<b>x</b>',reporter:'S',phone:'000',ref:'r1'};
t('ticket saved, emailed, hall marked down',()=>{const m=M(GS);const r=m.call('addTicket',tk,m.mgr('AAA'));return r.id==='TKT-0001'&&m.mail.length===1&&/Down/.test(m.row('PRJ-AAA-H02').status)});
t('ticket email escapes HTML',()=>{const m=M(GS);m.call('addTicket',tk,m.mgr('AAA'));return !m.mail[0].htmlBody.includes('<b>x</b>')});
t('same ticket twice gives one ticket',()=>{const m=M(GS),k=m.mgr('AAA');m.call('addTicket',tk,k);m.call('addTicket',tk,k);return m.T.Tickets.last()===2});
t('solve then reopen clears solved time',()=>{const m=M(GS),k=m.admin();m.call('addTicket',tk,k);m.call('updateTicket',{id:'TKT-0001',status:'Solved',solution:'s'},k);m.call('updateTicket',{id:'TKT-0001',status:'Open'},k);return m.T.Tickets.v[1][12]===''});
t('lock always released after an error',()=>{const m=M(GS);m.raw('{"action":');m.call('addLog',null,m.admin());return m.locked()===0});
// Bugs found by the office staff on 2026-12-28. Keep these, so the bugs can not come back.
t('record IDs stay unique after a Logs row is deleted by hand',()=>{const m=M(GS),k=m.admin();for(let i=0;i<4;i++)m.call('addLog',log('PRJ-AAA-H01'),k);m.T.Logs.deleteRow(3);m.call('addLog',log('PRJ-AAA-H01'),k);const ids=m.T.Logs.v.slice(1).map(r=>r[0]);return new Set(ids).size===ids.length||ids});
t('log for a hall that does not exist is refused',()=>{const m=M(GS);const r=m.call('addLog',log('PRJ-AAA-H99'),m.mgr('AAA'));return r.ok===false||{reply:r,logRows:m.T.Logs.last()-1}});
t('hours that are not a number are refused',()=>{const m=M(GS);const r=m.call('addLog',log('PRJ-AAA-H01',{log:{hours:'abc'},d:{runtimeHrs:'abc'}}),m.mgr('AAA'));return r.ok===false||{reply:r,sheetHours:m.row('PRJ-AAA-H01').runtimeHrs}});
t('unknown status in a service log is refused',()=>{const m=M(GS);const r=m.call('addLog',log('PRJ-AAA-H01',{d:{status:'Banana'}}),m.mgr('AAA'));return r.ok===false||{reply:r,status:m.row('PRJ-AAA-H01').status}});
// Each record: [hours for the hall, typed how many minutes ago, other log fields]. They arrive in the order given.
const seq=(list,id='PRJ-AAA-H02')=>{const m=M(GS);m.call('load',{},m.admin());const k=m.mgr('AAA');let r;list.forEach(([h,min,x])=>{r=m.call('addLog',log(id,{log:{date:day(0),typedAt:min===null?undefined:Date.now()-min*6e4,...x},d:{runtimeHrs:h}}),k)});return {h:m.row(id).runtimeHrs,kept:!!r.hoursKept,rows:m.T.Logs.last()-1}};
const is=(r,h,kept,rows=2)=>r.h===h&&r.kept===kept&&r.rows===rows||r;
const LR={cat:'Lamp Replacement'},DAY=1440;
t('late offline record does not overwrite newer lamp hours',()=>is(seq([[1900,0],[1820,6*DAY,{date:day(-6)}]]),1900,true));
t('late offline record does not undo a lamp replacement',()=>is(seq([[0,0,LR],[1830,4*DAY,{date:day(-4)}]]),0,true));
t('late record from the same day does not undo a lamp replacement',()=>is(seq([[0,0,LR],[1845,180]]),0,true));
t('lamp replacement entered a day later still resets the hours',()=>is(seq([[1950,60],[0,0,{...LR,date:day(-1)}]]),0,false));
t('two phones offline: the hours typed last win',()=>is(seq([[1820,5*DAY],[1860,3*DAY]]),1860,false));
t('one offline phone: PM, then lamp replacement the same day',()=>is(seq([[1850,90],[0,60,LR]]),0,false));
t('one offline phone: a typo, then the correction',()=>is(seq([[9999,90],[1820,89]]),1820,false));
t('one offline phone: replacement, then a new reading',()=>is(seq([[0,90,LR],[5,30]]),5,false));
t('one offline phone: projector swap, then a reading',()=>{const m=M(GS);m.call('load',{},m.admin());const k=m.admin(),id='PRJ-AAA-H01',x=log(id).log;m.call('swap',{group:'projector',a:id,b:'PRJ-BBB-H01',hoursA:5150,logs:[{...x,typedAt:Date.now()-9e6}]},k);m.call('addLog',{prjId:id,runtimeHrs:5177,log:{...x,typedAt:Date.now()-6e6}},k);return m.row(id).runtimeHrs===5177||m.row(id).runtimeHrs});
t('a phone clock that is ahead does not freeze a hall',()=>{const m=M(GS);m.call('load',{},m.admin());const k=m.mgr('AAA'),id='PRJ-AAA-H01';m.call('addLog',log(id,{log:{typedAt:Date.now()+9e9}}),k);const c=m.T.Logs.v[0].indexOf('typedAt');return m.T.Logs.v[1][c]<=new Date(Date.now()+8*36e5).toISOString().slice(0,19).replace('T',' ')});
t('a page before v2.9.3 can still save',()=>is(seq([[1810,0],[1820,null]]),1820,false));
t('works before IT has signed in (no typedAt column yet)',()=>{const m=M(GS),k=m.mgr('AAA'),id='PRJ-AAA-H01';m.call('addLog',log(id,{log:{typedAt:Date.now()}}),k);const r=m.call('addLog',log(id,{log:{typedAt:Date.now()},d:{runtimeHrs:5300}}),k);return r.ok&&m.row(id).runtimeHrs===5300});
t('a status on a late record is still saved',()=>{const m=M(GS);m.call('load',{},m.admin());const k=m.mgr('AAA'),id='PRJ-AAA-H02';m.call('addLog',log(id,{log:{typedAt:Date.now()},d:{runtimeHrs:0}}),k);m.call('addLog',log(id,{log:{typedAt:Date.now()-9e6},d:{runtimeHrs:1830,status:'Needs Attention'}}),k);return m.row(id).status==='Needs Attention'&&m.row(id).runtimeHrs===0});
t('swap keeps firmware readable when Sheets took it for a date',()=>{const m=M(GS);const c=m.T.Screens.v[0].indexOf('prjFw');m.T.Screens.v[1][c]=new Date('2026-07-01T04:00:00Z');m.call('swap',{group:'projector',a:'PRJ-AAA-H01',b:'PRJ-BBB-H01'},m.admin());return m.row('PRJ-BBB-H01').prjFw==='2026-07-01'||m.row('PRJ-BBB-H01').prjFw});
t('swap keeps leading zeros in serials (plain-format cells)',()=>{const m=M(GS,{general:true});m.call('swap',{group:'projector',a:'PRJ-AAA-H01',b:'PRJ-BBB-H01'},m.admin());const s=m.row('PRJ-AAA-H01').prjSerial;return s==='001551'||{was:'001551',now:s}});
t('lamp replacement resets the hall to 0',()=>{const m=M(GS);m.call('addLog',log('PRJ-AAA-H02',{log:{date:day(0),cat:'Lamp Replacement',hours:1850},d:{runtimeHrs:0}}),m.mgr('AAA'));return m.row('PRJ-AAA-H02').runtimeHrs===0});
// Bugs fixed in v2.9.4.
const H2='PRJ-AAA-H02',HB='PRJ-BBB-H02';
// hall A got a lamp replacement now (0 h); a swap typed 3 days ago (A at 1820 h, B at 1800 h) arrives after it
const late=(group,o={})=>{const m=M(GS),k=m.admin();m.call('load',{},k);const L=(id,h,min,x)=>({...log(id,{log:{date:day(0),hours:h,typedAt:Date.now()-min*6e4,...x}}).log});
 m.call('addLog',{prjId:o.newer||H2,runtimeHrs:0,log:L(o.newer||H2,1950,0,LR)},k);const x={cat:'Parts Swapping',date:day(-3),...o.x};
 const r=m.call('swap',{group,a:H2,b:HB,hoursA:1820,date:day(-3),tech:'T',logs:[L(H2,1820,3*DAY,x),L(HB,1800,3*DAY,{...x,...(group==='server'?{typedAt:undefined}:{})})]},k);
 return {A:m.row(H2).runtimeHrs,B:m.row(HB).runtimeHrs,kept:!!r.hoursKept,rows:m.T.Logs.last()-1,serial:m.row(H2)[group==='server'?'srvSerial':'prjSerial']}};
const eq=(r,w)=>JSON.stringify(r)===JSON.stringify(w)||r;
t('late server swap keeps the newer hours',()=>eq(late('server'),{A:0,B:1800,kept:true,rows:3,serial:'001772'}));
t('late server swap from an older page (no typedAt) keeps the newer hours',()=>eq(late('server',{x:{typedAt:undefined,id:'TMP-'+(Date.now()-3*864e5)+'-A'}}),{A:0,B:1800,kept:true,rows:3,serial:'001772'}));
t('late projector swap: the hall keeps 0 h, its old unit takes 1820 h along',()=>eq(late('projector'),{A:0,B:1820,kept:true,rows:3,serial:'001552'}));
t('late lamp swap: the hall keeps 0 h, the old lamp takes 1820 h along',()=>eq(late('lamp'),{A:0,B:1820,kept:true,rows:3,serial:'000552'}));
t('late projector swap: newer hours of the other hall are kept too',()=>eq(late('projector',{newer:HB}),{A:1800,B:0,kept:true,rows:3,serial:'001552'}));
t('a swap in the right order still moves the hours',()=>{const m=M(GS),k=m.admin();const r=m.call('swap',{group:'projector',a:H2,b:HB,hoursA:1820,logs:[]},k);return m.row(H2).runtimeHrs===1800&&m.row(HB).runtimeHrs===1820&&!r.hoursKept});
for(const [n,x]of[['an unknown status',{statusA:'Banana'}],['a future date',{date:day(5)}],['hours that are not a number',{hoursA:'abc'}]])t('swap refuses '+n,()=>{const m=M(GS);const r=m.call('swap',{group:'projector',a:H2,b:HB,logs:[],...x},m.admin());return r.ok===false&&m.row(H2).prjSerial==='000552'&&!m.T.Movements||r});
// Phone clock is off by some days: typed some minutes ago and sent now, both on the phone's clock.
const phone=(m,k,off,min,h,x)=>{const c=Date.now()+off*864e5;return m.raw(JSON.stringify({action:'addLog',token:k,opId:'op-phone-'+Math.random().toString(36).slice(2),sentAt:c,data:log(H2,{log:{date:day(0),typedAt:c-min*6e4,...x},d:{runtimeHrs:h}})}))};
const clocks=list=>{const m=M(GS),k=m.admin();m.call('load',{},k);let r;list.forEach(a=>{r=phone(m,k,...a)});return {h:m.row(H2).runtimeHrs,kept:!!r.hoursKept,rows:m.T.Logs.last()-1}};
t('phone clock one day slow: a lamp replacement saved now still counts',()=>is(clocks([[0,30,1830],[-1,0,0,LR]]),0,false));
t('phone clock two days fast: its late offline record stays old',()=>is(clocks([[0,60,0,LR],[2,3*DAY,1830]]),0,true));
t('phone clock right: a late offline record stays old',()=>is(clocks([[0,0,0,LR],[0,3*DAY,1830]]),0,true));
// One phone, off seconds behind: a typo and its correction, typed 15 s apart. The typo takes 20 s to arrive, the correction 1 s.
const typo=off=>{const m=M(GS),k=m.admin();m.call('load',{},k);const real=Date.now,T=real()-6e4;let r;try{[[9999,0,0,20],[1820,15,21,22]].forEach(([h,typed,sent,arrive],i)=>{Date.now=()=>T+arrive*1e3;const ph=s=>T+(s-off)*1e3;r=m.raw(JSON.stringify({action:'addLog',token:k,opId:'op-typo-000'+i,sentAt:ph(sent),data:log(H2,{log:{date:day(0),typedAt:ph(typed)},d:{runtimeHrs:h}})}))})}finally{Date.now=real}return {h:m.row(H2).runtimeHrs,kept:!!r.hoursKept,rows:m.T.Logs.last()-1}};
for(const [n,off]of[['right',0],['about 2 minutes slow',115],['about 2 minutes fast',-130],['one day slow',86400],['one day fast',-86400]])t('quick correction counts although the typo travelled slowly, phone clock '+n,()=>is(typo(off),1820,false));
// A server swap for which nobody typed new hours: its time is beside the logs
const untouched=(o,first)=>{const m=M(GS),k=m.admin();m.call('load',{},k);const L=(id,min,x)=>({...log(id,{log:{date:day(0),hours:1800,typedAt:min===null?undefined:Date.now()-min*6e4,...x}}).log});const lamp=min=>m.call('addLog',{prjId:H2,runtimeHrs:0,log:L(H2,min,LR)},k),x={cat:'Parts Swapping'};if(first)lamp(0);
 const r=m.call('swap',{group:'server',a:H2,b:HB,typedAt:Date.now()-60*6e4,hoursA:1800,logs:[L(H2,null,x),L(HB,null,x)],...o},k);if(!first)lamp(120);return {h:m.row(H2).runtimeHrs,kept:!!r.hoursKept,rows:m.T.Logs.last()-1}};
t('server swap without new hours does not block an earlier lamp replacement',()=>is(untouched({}),0,false,3));
t('late server swap without new hours keeps the newer hours',()=>is(untouched({},true),0,true,3));
for(const v of['  ',[]])t('hours '+JSON.stringify(v)+' are refused',()=>{const m=M(GS),k=m.admin();return m.call('addLog',log(H2,{log:{hours:v}}),k).ok===false&&m.call('addLog',log(H2,{d:{runtimeHrs:v}}),k).ok===false&&m.call('swap',{group:'lamp',a:H2,b:HB,hoursA:v,logs:[]},k).ok===false&&m.T.Logs.last()===1});
// A report whose reply was lost, sent again with the same ref
const again=(x,mid,first={})=>{const m=M(GS),k=m.mgr('AAA');const a={...tk,severity:'Show affected',description:'dim',...first};m.call('addTicket',a,k);if(mid)mid(m);const r=m.call('addTicket',{...a,...x},k);const h=m.T.Tickets.v[0];return {m,k,r,a,rows:m.T.Tickets.v.slice(1).map(v=>Object.fromEntries(h.map((q,i)=>[q,v[i]])))}};
t('report sent again as Show stopped updates its ticket, marks the hall down, emails',()=>{const {m,r,rows}=again({severity:'Show stopped',description:'=now <b>black</b>',reporter:'S2',phone:'0123'});const w=rows[0];return rows.length===1&&r.id==='TKT-0001'&&r.emailed&&r.markedDown&&w.severity==='Show stopped'&&w.description==='=now <b>black</b>'&&w.reporter==='S2'&&w.phone==='0123'&&/Down/.test(m.row(H2).status)&&m.mail.length===2&&/STOPPED/.test(m.mail[1].subject)&&!m.mail[1].htmlBody.includes('<b>')||{r,rows,mails:m.mail.length,hall:m.row(H2).status}});
t('changed report sent twice: one ticket, no third email',()=>{const x={severity:'Show stopped',description:'black'},{m,k,a}=again(x);const r=m.call('addTicket',{...a,...x},k);return m.T.Tickets.last()===2&&m.mail.length===2&&r.emailed&&r.markedDown});
t('same report sent twice sends one email',()=>{const {m,rows}=again({});return rows.length===1&&m.mail.length===1});
t('changed report after IT started on the ticket becomes a new ticket',()=>{const {m,r,rows}=again({severity:'Show stopped'},m=>m.call('updateTicket',{id:'TKT-0001',status:'In progress'},m.admin()));return rows.length===2&&r.id==='TKT-0002'&&rows[0].severity==='Show affected'&&rows[0].status==='In progress'&&/Down/.test(m.row(H2).status)||{r,rows}});
t('changed report for another hall becomes a new ticket',()=>{const {r,rows}=again({prjId:'PRJ-AAA-H01'});return rows.length===2&&r.id==='TKT-0002'&&rows[0].hallId==='AAA-H02'});
t('urgency lowered: the ticket changes, the hall stays down',()=>{const {m,r,rows}=again({severity:'Not urgent'},null,{severity:'Show stopped'});return rows.length===1&&rows[0].severity==='Not urgent'&&/Down/.test(m.row(H2).status)&&r.markedDown||{r,rows}});
t('changed report with a missing field changes nothing',()=>{const {r,rows}=again({severity:'Banana'});return r.ok===false&&rows[0].severity==='Show affected'});
t('the ref of a report is not sent to the page',()=>{const {m,k}=again({});return !('ref'in m.call('load',{},k).tickets[0])});
console.log(out.join('\n'));console.log(p+' passed, '+f+' failed');
process.exit(f?1:0);
