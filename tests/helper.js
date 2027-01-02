'use strict';
// Runs the real handler against an in-process PostgreSQL that is built from the real SQL files.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),Module=require('node:module');
const {PGlite}=require('@electric-sql/pglite');
const root=path.join(__dirname,'..');
const SQL=['db/schema.sql','db/event.sql',...fs.readdirSync(path.join(root,'migrations')).sort().map(f=>'migrations/'+f)];
const JPEG='data:image/jpeg;base64,/9j/2Q==';
process.env.JADE_DATABASE_URL='test';process.env.JADE_ADMIN_KEY='test-admin';process.env.JADE_EVENT_CODE='test-event';
let db,lock=Promise.resolve();
const acquire=()=>{let free;const before=lock;lock=new Promise(r=>free=r);return before.then(()=>free)};
const run=async(t,p)=>{const r=await db.query(t,p);return {rows:r.rows,rowCount:r.affectedRows||r.rows.length}};
class Pool{on(){} async query(t,p){const free=await acquire();try{return await run(t,p)}finally{free()}} async connect(){const free=await acquire();return {query:run,release:free}}}
const load=Module._load;Module._load=function(n,...a){return n==='pg'?{Pool}:load.call(this,n,...a)};
const handler=require('../api/event');Module._load=load;
async function setup(){
 db=new PGlite();await db.exec('CREATE ROLE jade_app');
 for(const f of SQL)await db.exec(fs.readFileSync(path.join(root,f),'utf8'));
 await db.exec('SET ROLE jade_app');   // same limited rights as production
}
const asOwner=async(t,p)=>{await db.exec('RESET ROLE');try{return await db.query(t,p)}finally{await db.exec('SET ROLE jade_app')}};
async function call(action,body={},{admin=false,mode='field',headers}={}){
 let status=200,data;
 await handler({method:'POST',headers:headers||(admin?{'x-jade-admin':'test-admin'}:{'x-jade-event':'TEST-EVENT'}),body:{action,mode,...body}},{setHeader(){},status(s){status=s;return this},json(v){data=v;return v}});
 return {status,data};
}
const cred=()=>({id:crypto.randomUUID(),token:crypto.randomBytes(32).toString('hex')});
async function join(name,mode='field',c=cred()){const r=await call('join',{...c,name},{mode});if(r.status!==200)throw Error(r.data.error);return {name,id:r.data.id,token:c.token}}
const who=p=>({id:p.id,token:p.token});
// 28 expected teachers, all joined. Returns people grouped by team with the lead first.
async function event(count=28){
 await setup();
 for(let i=1;i<=count;i++)await asOwner("INSERT INTO jw_expected_roster(mode,name,sort_order) VALUES('field',$1,$2)",['선생님'+i,i]);
 const people=await Promise.all(Array.from({length:count},(_,i)=>join('선생님'+(i+1))));
 const teams={};
 for(const p of people){const me=(await call('status',who(p))).data.me;p.lead=me.lead;(teams[me.number]??=[])[me.lead?'unshift':'push'](p)}
 return {people,teams};
}
async function finishAll(teams,{skipPhoto=[]}={}){
 for(const [n,t] of Object.entries(teams))for(const mission of ['walk','talk','photo','fourcut']){
  const body=mission==='photo'&&skipPhoto.includes(+n)?{skip:true}:{jpeg:JPEG,consent:true,shared:true};
  const r=await call('mission',{...who(t[0]),mission,...body});if(r.status!==200)throw Error(r.data.error);
 }
}
module.exports={setup,asOwner,call,cred,join,who,event,finishAll,JPEG,query:(t,p)=>db.query(t,p),exec:t=>db.exec(t)};
