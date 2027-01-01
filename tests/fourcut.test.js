'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),Module=require('node:module');
const id='123e4567-e89b-42d3-a456-426614174000',token='a'.repeat(64),jpeg='data:image/jpeg;base64,/9j/2Q==';
let team=1,phase='play',done=[],saved=null,shared=false,liked=false,comments=[];
process.env.JADE_DATABASE_URL='test';process.env.JADE_ADMIN_KEY='test-admin-only';process.env.JADE_EVENT_CODE='TEST-EVENT';
const query=async(sql,params)=>{
 if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {};
 if(sql.includes('SELECT * FROM jw_event'))return {rows:[{phase}]};
 if(sql.includes('SELECT id,name,number,voted_for,token_hash'))return {rows:[{id,number:team,token_hash:crypto.createHash('sha256').update(token).digest('hex')}]};
 if(sql.includes("UPDATE jw_group SET done=array_append(done,'fourcut')")){
  assert.equal(params[1],team);if(done.includes('fourcut'))return {rowCount:0};
  done.push('fourcut');saved=params[2];shared=params[3];return {rowCount:1};
 }
 if(sql.includes('SELECT fourcut_photo'))return {rows:[{fourcut_photo:saved,fourcut_shared:shared}]};
 if(sql.includes('SELECT fourcut_shared,'))return {rows:[{fourcut_shared:shared,has_photo:!!saved}]};
 if(sql.includes('INSERT INTO jw_fourcut_like')){liked=true;return {rowCount:1}}
 if(sql.includes('DELETE FROM jw_fourcut_like')){liked=false;return {rowCount:1}}
 if(sql.includes('SELECT count(*)::int AS count FROM jw_fourcut_comment'))return {rows:[{count:comments.length}]};
 if(sql.includes('INSERT INTO jw_fourcut_comment')){comments.push(params);return {rowCount:1}}
 if(sql.includes('UPDATE jw_group SET fourcut_shared=false')){shared=false;return {rowCount:1}}
 if(sql.includes('DELETE FROM jw_fourcut_comment')){comments=comments.filter(v=>v[0]!==params[2]);return {rowCount:1}}
 throw Error(sql);
};
const load=Module._load;Module._load=function(name,...args){if(name==='pg')return {Pool:class{on(){} query(...a){return query(...a)} async connect(){return {query,release(){}}}}};return load.call(this,name,...args)};
const handler=require('../api/event');Module._load=load;
async function call(action,body={},headers={'x-jade-event':'TEST-EVENT'}){let status=200,data;await handler({method:'POST',headers,body:{action,mode:'practice',number:1,id,token,...body}},{setHeader(){},status(s){status=s;return this},json(v){data=v;return v}});return {status,data}}
test('fourcut requires valid JPEG and consent; one score per team, private access',async()=>{
 assert.equal((await call('mission',{mission:'fourcut',jpeg})).status,400);
 assert.equal((await call('mission',{mission:'fourcut',jpeg:'bad',consent:true})).status,400);
 assert.equal((await call('mission',{mission:'fourcut',jpeg,consent:true})).status,200);
 assert.equal((await call('mission',{mission:'fourcut',jpeg,consent:true})).status,409);
 assert.deepEqual(done,['fourcut']);assert.equal(saved,jpeg);
 assert.equal((await call('fourcut-image')).data.jpeg,jpeg);
 team=2;assert.equal((await call('fourcut-image')).status,404);
 assert.equal((await call('fourcut-image',{}, {'x-jade-admin':'test-admin-only'})).data.jpeg,jpeg);
 phase='results';assert.equal((await call('mission',{mission:'fourcut',jpeg,consent:true})).status,409);
});

test('social gallery honors consent, supports one like, comments, and hiding',async()=>{
 team=2;phase='play';shared=false;
 assert.equal((await call('fourcut-like',{liked:true})).status,403);
 assert.equal((await call('fourcut-comment',{body:'hi'})).status,403);
 shared=true;
 assert.equal((await call('fourcut-image')).status,200);
 assert.equal((await call('fourcut-like',{liked:true})).status,200);assert.equal(liked,true);
 assert.equal((await call('fourcut-like',{liked:false})).status,200);assert.equal(liked,false);
 assert.equal((await call('fourcut-comment',{body:' ' })).status,400);
 assert.equal((await call('fourcut-comment',{body:'멋진 사진!'})).status,200);assert.equal(comments.length,1);
 assert.equal((await call('fourcut-hide')).status,403);
 assert.equal((await call('fourcut-hide',{}, {'x-jade-admin':'test-admin-only'})).status,200);
 assert.equal((await call('fourcut-image')).status,404);
});
