'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),Module=require('node:module');
const id='123e4567-e89b-42d3-a456-426614174000',token='a'.repeat(64);
let phase='play',pNum=1,teamShare=true,downloadAllowed=true,shared=true,approved=true;
const photo='data:image/jpeg;base64,/9j/2Q==',result='data:image/jpeg;base64,/9j/2Q==';
process.env.JADE_DATABASE_URL='test';process.env.JADE_ADMIN_KEY='test-admin-only';process.env.JADE_EVENT_CODE='TEST-EVENT';
const load=Module._load;Module._load=function(name,...args){
 if(name==='pg')return {Pool:class{
 on(){}
 async query(text){
  if(text.includes('SELECT * FROM jw_event'))return {rows:[{phase}]};
  if(text.includes('SELECT * FROM jw_group'))return {rows:[{number:1,photo,result,team_share:teamShare,download_allowed:downloadAllowed,shared,approved}]};
  if(text.includes('SELECT id,name,number,voted_for,token_hash'))return {rows:[{id,number:pNum,token_hash:crypto.createHash('sha256').update(token).digest('hex')}]};
  throw Error(text);
 }
 }};
 return load.call(this,name,...args);
};
const handler=require('../api/event');Module._load=load;
async function image(body={},headers={'x-jade-event':'TEST-EVENT'}){let status=200,data;const res={setHeader(){},status(s){status=s;return this},json(v){data=v;return v}};await handler({method:'POST',headers,body:{action:'image',mode:'practice',number:1,id,token,...body}},res);return {status,data}}
test('photo access and saving respect current permission',async()=>{
 assert.equal((await image({original:true})).data.canSave,true);
 pNum=2;assert.equal((await image({original:true})).status,404);
 pNum=1;teamShare=false;assert.equal((await image({original:true})).status,404);
 assert.equal((await image({original:false})).status,404);
 phase='reveal';downloadAllowed=false;let r=await image();assert.equal(r.status,200);assert.equal(r.data.canSave,false);
 downloadAllowed=true;r=await image();assert.equal(r.data.canSave,true);
 shared=false;assert.equal((await image()).status,404);
 r=await image({original:true},{'x-jade-admin':'test-admin-only'});assert.equal(r.status,200);assert.equal(r.data.canSave,true);
});
