// Runs the real .gs file against an in-memory copy of Google Sheets. General cells auto-convert text like Sheets does.
const fs=require('fs'),vm=require('vm'),crypto=require('crypto');
class Sh{constructor(n){this.n=n;this.v=[];this.f={}}
 last(){let r=this.v.length;while(r&&this.v[r-1].every(x=>x===''||x===undefined))r--;return r}
 getLastRow(){return this.last()} getLastColumn(){return Math.max(0,...this.v.map(r=>r.length))}
 getMaxColumns(){return 100} getMaxRows(){return 1000} insertColumnsAfter(){} setFrozenRows(){}
 deleteColumn(c){this.v.forEach(r=>r.splice(c-1,1));const f={};for(const k in this.f){let[a,b]=k.split(',').map(Number);if(b===c)continue;f[a+','+(b>c?b-1:b)]=this.f[k]}this.f=f}
 deleteRow(r){this.deleteRows(r,1)} deleteRows(r,n){this.v.splice(r-1,n);const f={};for(const k in this.f){let[a,b]=k.split(',').map(Number);if(a>=r+n)a-=n;else if(a>=r)continue;f[a+','+b]=this.f[k]}this.f=f}
 getDataRange(){return this.getRange(1,1,Math.max(1,this.last()),Math.max(1,this.getLastColumn()))}
 put(r,c,x){while(this.v.length<r)this.v.push([]);const row=this.v[r-1];while(row.length<c)row.push('');
  if(typeof x==='string'&&this.f[r+','+c]!=='@'&&/^-?\d+(\.\d+)?$/.test(x.trim()))x=Number(x);row[c-1]=x===undefined||x===null?'':x}
 getRange(r,c,h=1,w=1){const s=this;const R={getValues(){return Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>{const x=(s.v[r-1+i]||[])[c-1+j];return x===undefined?'':x}))},getValue(){return R.getValues()[0][0]},
  setValues(a){a.forEach((row,i)=>row.forEach((x,j)=>s.put(r+i,c+j,x)));return R},setValue(x){s.put(r,c,x);return R},
  setNumberFormat(f){for(let i=0;i<Math.min(h,200);i++)for(let j=0;j<w;j++)s.f[(r+i)+','+(c+j)]=f;return R}};return R}}
module.exports=function(gs,opt={}){
 const T={},props={},cache={},mail=[];const add=(n,rows)=>{const s=T[n]=new Sh(n);rows.forEach((r,i)=>r.forEach((x,j)=>{if(typeof x==='string')s.f[(i+1)+','+(j+1)]=opt.general?undefined:'@';s.v[i]=s.v[i]||[];s.v[i][j]=x}))};
 const S=['branch','screenNum','hallId','prjId','srvId','srvMake','srvModel','srvSerial','srvFw','prjMake','prjModel','prjSerial','prjFw','lightType','ratedHrs','runtimeHrs','seats','ratio','installDate','notes','status'];
 add('Branches',[['code','name','city','state','zip','kdmEmail','contact','phone','email'],['AAA','Sample North','Town A','State','01000','kdm@example.com','Sample','000','a@example.com'],['BBB','Sample South','Town B','State','02000','kdm@example.com','Sample','000','b@example.com']]);
 const rows=[S];['AAA','BBB'].forEach((b,k)=>{for(let i=1;i<=3;i++)rows.push([b,i,`${b}-H0${i}`,`PRJ-${b}-H0${i}`,`SRV-${b}-H0${i}`,'GDC','SR-1000',`00${k}77${i}`,'1.0','Barco','SP4K-15C',`00${k}55${i}`,'2.0',i==2?'Xenon':'Laser',i==2?2000:30000,i==2?1800:5000+i*100,150,'Scope','2024-01-01','','Active'])});
 add('Screens',rows);add('Logs',[['id','date','prjId','hallId','model','cat','hours','fl','temp','cost','tech','notes','checklist','loggedAt']]);
 const ss={getSheetByName:n=>T[n]||null,insertSheet:n=>T[n]=new Sh(n)};
 let locked=0;
 const fmt=(d,tz,f)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));return f.replace('yyyy',p.year).replace('MM',p.month).replace('dd',p.day).replace('HH',p.hour).replace('mm',p.minute).replace('ss',p.second)};
 const ctx={console,Date,SpreadsheetApp:{getActiveSpreadsheet:()=>ss,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]||null,setProperty:(k,v)=>props[k]=v})},CacheService:{getScriptCache:()=>({get:k=>cache[k]||null,put:(k,v)=>cache[k]=v,remove:k=>delete cache[k]})},
 LockService:{getScriptLock:()=>({waitLock(){locked++},releaseLock(){locked--}})},MailApp:{sendEmail:m=>mail.push(m)},
 Utilities:{getUuid:()=>crypto.randomUUID(),Charset:{UTF_8:1},computeHmacSha256Signature:(t,k)=>crypto.createHmac('sha256',k).update(t).digest(),base64EncodeWebSafe:b=>Buffer.from(b).toString('base64').replace(/\+/g,'-').replace(/\//g,'_'),formatDate:fmt},
 ContentService:{MimeType:{JSON:1},createTextOutput:t=>({t,setMimeType(){return this}})}};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(gs,'utf8').replace("const ADMIN_PASSWORD = ''","const ADMIN_PASSWORD = 'test-pass-123'").replace("const ALERT_EMAIL = ''","const ALERT_EMAIL = 'it@example.com'"),ctx);
 let n=0;const raw=s=>JSON.parse(ctx.doPost({postData:{contents:s}}).t);
 const call=(action,data,token,opId)=>raw(JSON.stringify({action,data,token,opId:opId===undefined?'op-test-'+(++n):opId}));
 const tok=(role,x)=>call('login',{role,...x}).token;
 return {T,mail,raw,call,tok,admin:()=>tok('IT Administrator',{password:'test-pass-123'}),mgr:b=>tok('Cinema Manager',{branch:b}),row:id=>{const h=T.Screens.v[0],r=T.Screens.v.find(r=>r[3]===id);return Object.fromEntries(h.map((k,i)=>[k,r[i]]))},locked:()=>locked}};
