const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../functions/api/community/[[path]].js"),"utf8");
const load=()=>import("../functions/api/community/[[path]].js");
const origin="https://example.test",enabled={COMMUNITY_ENABLED:"1",COMMUNITY_POLICY_VERSION:"2026-11-v2",GOOGLE_CLIENT_ID:"test",GOOGLE_CLIENT_SECRET:"test",COMMUNITY_ORIGIN:origin,COMMUNITY_DB:{}};
test("missing configuration fails closed",async()=>{
 const {onRequest}=await load();const r=await onRequest({request:new Request(origin+"/api/community/me"),env:{}});
 assert.equal(r.status,503);assert.equal((await r.json()).enabled,false);
});
test("anonymous identity and unauthorized admin routes do not expose data",async()=>{
 const {onRequest}=await load();let r=await onRequest({request:new Request(origin+"/api/community/me"),env:enabled});
 assert.equal(r.status,200);assert.equal((await r.json()).member,null);
 r=await onRequest({request:new Request(origin+"/api/community/admin"),env:enabled});assert.equal(r.status,401);
});
test("cross-site POST fails before mutation; under-14 declaration rejected",async()=>{
 const {onRequest}=await load();
 const req=(o,body)=>new Request(origin+"/api/community/login",{method:"POST",headers:{Origin:o,"Content-Type":"application/json"},body:JSON.stringify(body)});
 let r=await onRequest({request:req("https://other.test",{age:true,terms:true,privacy:true,policy:"2026-11-v2"}),env:enabled});assert.equal(r.status,403);
 r=await onRequest({request:req(origin,{age:false,terms:true,privacy:true,policy:"2026-11-v2"}),env:enabled});assert.equal(r.status,400);
});
test("non-admin member cannot create notice",async()=>{
 const {onRequest}=await load();
 const m={id:"user",subject:"regular",nickname:"test",suspended:0,policy:"2026-11-v2"};
 const env={...enabled,COMMUNITY_DB:{prepare(sql){assert.match(sql,/FROM sessions/);return {bind(){return {first:async()=>m}}}}}};
 const r=await onRequest({request:new Request(origin+"/api/community/post",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",Cookie:"fg_session="+"a".repeat(64)},body:JSON.stringify({category:"free",prefix:"notice",title:"test",body:"test"})}),env});
 assert.equal(r.status,403);
});
test("popular feed applies inclusive 30-vote threshold before pagination",async()=>{
 const {onRequest}=await load();
 let sql="";
 const env={...enabled,COMMUNITY_DB:{prepare(s){if(s.includes("sqlite_master"))return {first:async()=>({n:8})};if(s.startsWith("UPDATE posts SET category="))return {run:async()=>({})};sql=s;return {bind(){return {all:async()=>({results:[{id:2,likes:30}]})}}}}}};
 const r=await onRequest({request:new Request(origin+"/api/community/posts?category=popular"),env});
 assert.equal(r.status,200);
 assert.match(sql,/WHERE .*p\.hidden=0.*\(\(SELECT count\(\*\) FROM votes v WHERE v\.post_id=p\.id\)-\(SELECT count\(\*\) FROM post_dislikes d WHERE d\.post_id=p\.id\)\)>=30.*ORDER BY likes DESC.*LIMIT 30/);
});
test("popular is a read-only derived category, even for authenticated members",async()=>{
 const {onRequest}=await load();
 const m={id:"user",subject:"regular",nickname:"test",suspended:0,policy:"2026-11-v2"};
 const env={...enabled,COMMUNITY_DB:{prepare(sql){assert.match(sql,/FROM sessions/);return {bind(){return {first:async()=>m}}}}}};
 const r=await onRequest({request:new Request(origin+"/api/community/post",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",Cookie:"fg_session="+"a".repeat(64)},body:JSON.stringify({category:"popular",prefix:"normal",title:"test",body:"test"})}),env});
 assert.equal(r.status,400);
});

test("views count once per visitor per day, exclude known bots and hidden posts",async()=>{
 const {sql,env}=fixture(),{onRequest}=await load();
 const view=async(ua,ip,id=1,who="")=>{
  const headers={Origin:origin,"Content-Type":"application/json","User-Agent":ua,"CF-Connecting-IP":ip};
  if(who)headers.Cookie="fg_session="+who.repeat(64);
  const r=await onRequest({request:new Request(origin+"/api/community/view",{method:"POST",headers,body:JSON.stringify({post_id:id})}),env});
  assert.equal(r.status,200);return r.json();
 };
 try{
  assert.equal((await view("Mozilla/5.0","192.0.2.1")).counted,true);
  assert.equal((await view("Mozilla/5.0","192.0.2.1")).counted,false);
  assert.equal((await view("ChatGPT-User","192.0.2.2")).counted,false);
  assert.equal((await view("Mozilla/5.0","192.0.2.2")).counted,true);
  assert.equal((await view("Mozilla/5.0","192.0.2.3",1,"a")).counted,false);
  assert.equal(sql.prepare("SELECT views FROM posts WHERE id=1").get().views,2);
  sql.prepare("UPDATE posts SET hidden=1 WHERE id=1").run();
  assert.equal((await view("Mozilla/5.0","192.0.2.4")).counted,false);
  assert.equal(sql.prepare("SELECT views FROM posts WHERE id=1").get().views,2);
 }finally{sql.close()}
});

test("login state queue is cleaned and capped before inserting more OAuth state",async()=>{
 const {onRequest}=await load();const seen=[];
 const env={...enabled,COMMUNITY_DB:{prepare(sql){seen.push(sql);return {bind(){return {
  first:async()=>sql.startsWith("SELECT count(*)")?{n:1000}:null,
  run:async()=>({meta:{changes:1}})
 }}}}}};
 const r=await onRequest({request:new Request(origin+"/api/community/login",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({age:true,terms:true,privacy:true,policy:"2026-11-v2"})}),env});
 assert.equal(r.status,429);
 assert.ok(seen.some(sql=>sql.startsWith("DELETE FROM oauth_states")));
 assert.ok(seen.some(sql=>sql.startsWith("SELECT count(*)")));
 assert.ok(!seen.some(sql=>sql.startsWith("INSERT INTO oauth_states")));
});


test("public verification uses the allowlisted subject, never a nickname, and never leaks subject",async()=>{
 const {onRequest}=await load();
 const rows=[{id:1,nickname:"피파고수",author_subject:"ordinary"},{id:2,nickname:"different",author_subject:"owner-sub"}];
 const env={...enabled,COMMUNITY_ADMIN_SUBS:"owner-sub",COMMUNITY_DB:{prepare(sql){if(sql.includes("sqlite_master"))return {first:async()=>({n:8})};if(sql.startsWith("UPDATE posts SET category="))return {run:async()=>({})};return {bind(){return {all:async()=>({results:rows}),first:async()=>rows[1]}}}}}};
 let r=await onRequest({request:new Request(origin+"/api/community/posts"),env});
 assert.equal(r.status,200);let j=await r.json();
 assert.deepEqual(j.posts.map(x=>x.verified),[false,true]);
 assert.ok(j.posts.every(x=>!("author_subject" in x)));
 r=await onRequest({request:new Request(origin+"/api/community/post?id=2"),env});
 assert.equal(r.status,200);j=await r.json();
 assert.equal(j.post.verified,true);assert.ok(!("author_subject" in j.post));
 assert.deepEqual(j.comments.map(x=>x.verified),[false,true]);
 assert.ok(j.comments.every(x=>!("author_subject" in x)));
});


// SQLite-backed D1 adapter: exercises actual legacy schema migration and transactional SQL.
const {DatabaseSync}=require("node:sqlite"),{createHash}=require("node:crypto");
const legacySchema=fs.readFileSync(path.join(__dirname,"../community/schema.sql"),"utf8").split("-- Community v2 additive migration")[0];
function fixture(){
 const sql=new DatabaseSync(":memory:");sql.exec(legacySchema);
 const insert=sql.prepare("INSERT INTO members(id,provider,subject,nickname,created,policy,age_confirmed) VALUES(?,?,?,?,?,?,1)");
 insert.run("a","google","owner-sub","피파고수",1,"2026-11-v2");insert.run("b","google","regular-sub","테스트회원",1,"2026-11-v2");
 const ts=Math.floor(Date.now()/1000)-3600;
 for(const [id,token] of [["a","a".repeat(64)],["b","b".repeat(64)]])sql.prepare("INSERT INTO sessions(hash,member_id,expires) VALUES(?,?,?)").run(createHash("sha256").update(token).digest("hex"),id,ts+86400);
 sql.prepare("INSERT INTO posts(author,category,prefix,title,body,created) VALUES('a','free','normal','old post','old body',?)").run(ts);
 sql.prepare("INSERT INTO comments(post_id,author,body,created) VALUES(1,'a','old comment',?)").run(ts);
 sql.exec("INSERT INTO votes(member_id,post_id) VALUES('b',1)");
 function prep(q,args=[]){return {bind(...a){return prep(q,a)},first:async()=>sql.prepare(q).get(...args)??null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>{const r=sql.prepare(q).run(...args);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}}}}}
 const db={prepare:prep,batch:async statements=>{sql.exec("BEGIN");try{const out=[];for(const st of statements)out.push(await st.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e}}};
 const env={...enabled,COMMUNITY_DB:db,COMMUNITY_ADMIN_SUBS:"owner-sub"};
 return {sql,env,ts};
}
async function callFixture(env,route,body=null,who=""){const {onRequest}=await load(),headers=who?{Cookie:"fg_session="+who.repeat(64)}:{};if(body!==null)Object.assign(headers,{Origin:origin,"Content-Type":"application/json"});const r=await onRequest({request:new Request(origin+"/api/community/"+route,{headers,method:body===null?"GET":"POST",...(body===null?{}:{body:JSON.stringify(body)})}),env});return {status:r.status,data:await r.json()}}
test("legacy database migrates in place; post votes switch, cancel, and reject own votes",async()=>{
 const {sql,env}=fixture();
 let r=await callFixture(env,"post?id=1",null,"b");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.post.likes,1);assert.equal(r.data.post.my_vote,1);assert.equal(r.data.post.rank.points,9);assert.equal(r.data.post.verified,true);assert.ok(!("author_id" in r.data.post));assert.ok(!("author_subject" in r.data.post));
 r=await callFixture(env,"vote",{post_id:1,value:-1},"b");assert.equal(r.status,200);
 r=await callFixture(env,"post?id=1",null,"b");assert.equal(r.data.post.likes,0);assert.equal(r.data.post.dislikes,1);assert.equal(r.data.post.my_vote,-1);assert.equal(r.data.post.rank.points,6);
 r=await callFixture(env,"posts");assert.equal(r.status,200);assert.equal(r.data.posts[0].likes,-1);
 r=await callFixture(env,"vote",{post_id:1,value:0},"b");assert.equal(r.status,200);
 r=await callFixture(env,"vote",{post_id:1,value:1},"a");assert.equal(r.status,403);
 assert.equal(sql.prepare("SELECT count(*) n FROM posts").get().n,1);
 assert.equal(sql.prepare("SELECT count(*) n FROM votes").get().n,0);
 assert.equal(sql.prepare("SELECT count(*) n FROM post_dislikes").get().n,0);
 sql.close();
});
test("comment replies, vote changes, owner edit and admin hide use existing records",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"comment",{post_id:1,parent_id:1,body:"reply"},"b");assert.equal(r.status,200,JSON.stringify(r.data));
 r=await callFixture(env,"post?id=1",null,"b");assert.equal(r.data.comments[1].parent_id,1);
 r=await callFixture(env,"comment-vote",{id:1,value:1},"b");assert.equal(r.status,200);
 r=await callFixture(env,"comment-vote",{id:1,value:-1},"b");assert.equal(r.status,200);
 r=await callFixture(env,"comment-vote",{id:1,value:1},"a");assert.equal(r.status,403);
 r=await callFixture(env,"edit-comment",{id:1,body:"bad edit"},"b");assert.equal(r.status,403);
 r=await callFixture(env,"edit-comment",{id:1,body:"updated"},"a");assert.equal(r.status,200);
 r=await callFixture(env,"edit-post",{id:1,title:"updated title",body:"updated body"},"a");assert.equal(r.status,200);
 r=await callFixture(env,"admin/comment",{id:2,hidden:true,reason:"test"},"b");assert.equal(r.status,403);
 r=await callFixture(env,"admin/comment",{id:2,hidden:true,reason:"test"},"a");assert.equal(r.status,200);
 r=await callFixture(env,"post?id=1");assert.equal(r.data.post.title,"updated title");assert.equal(r.data.comments.length,1);assert.equal(r.data.comments[0].dislikes,1);
 sql.close();
});
test("cat rank caps activity, excludes self votes, hides private identifiers",async()=>{
 const {env,sql,ts}=fixture();
 for(let i=0;i<8;i++)sql.prepare("INSERT INTO posts(author,category,prefix,title,body,created) VALUES('a','free','normal','spam','body',?)").run(ts);
 for(let i=0;i<12;i++)sql.prepare("INSERT INTO comments(post_id,author,body,created) VALUES(1,'a','spam',?)").run(ts);
 sql.exec("INSERT INTO votes(member_id,post_id) VALUES('a',1)");
 let r=await callFixture(env,"me",null,"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.member.rank.points,26);assert.equal(r.data.member.rank.level,1);assert.equal(r.data.member.rank.next,30);
 await callFixture(env,"comment-vote",{id:1,value:1},"b");
 await callFixture(env,"vote",{post_id:2,value:1},"b");
 r=await callFixture(env,"me",null,"a");assert.equal(r.data.member.rank.points,31);assert.equal(r.data.member.rank.level,2);
 assert.ok(!("subject" in r.data.member));sql.close();
});

test("seven enhancement ranks preserve XP and report grade boundaries",async()=>{
 const {sql,env}=fixture();
 const r=await callFixture(env,"me",null,"a");assert.equal(r.status,200);assert.equal(r.data.member.rank.grade,0);assert.equal(r.data.member.rank.name,"0강냥");
 await callFixture(env,"comment-vote",{id:1,value:1},"b");
 assert.equal((await callFixture(env,"me",null,"a")).data.member.rank.points,11);
 const src=source.match(/const LEVELS=(\[.*?\]);/);assert.ok(src);
 const levels=JSON.parse(src[1]);assert.deepEqual(levels.map(x=>x[2]),[0,1,3,5,8,11,13]);assert.deepEqual(levels.map(x=>x[0]),[0,30,100,500,2000,8000,16000]);
 sql.close();
});
test("admin overview counts full database, has seven KST buckets and denies ordinary member",async()=>{
 const {sql,env}=fixture();
 let r=await callFixture(env,"admin",null,"b");assert.equal(r.status,403);
 r=await callFixture(env,"admin",null,"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.stats.members,2);assert.equal(r.data.stats.posts,1);assert.equal(r.data.stats.comments,1);assert.equal(r.data.stats.open_reports,0);assert.equal(r.data.days.length,7);assert.ok(r.data.days.every(d=>Number.isInteger(d.posts)&&Number.isInteger(d.comments)&&Number.isInteger(d.members)));assert.equal(r.data.days.reduce((n,d)=>n+d.posts,0),1);assert.equal(r.data.posts[0].category,"free");sql.close();
});


test("legacy consent is not invented; explicit reconsent records v2 and purges expired rows",async()=>{
 const {sql,env,ts}=fixture();sql.prepare("UPDATE members SET policy=? WHERE id='b'").run("2026-11-v1");
 sql.prepare("INSERT INTO oauth_states VALUES(?,?,?,?)").run("expired","verifier",ts,"2026-11-v1");
 sql.prepare("INSERT INTO sessions VALUES(?,?,?)").run("expired","b",ts);
 sql.prepare("INSERT INTO audit(actor,action,target,reason,created) VALUES(?,?,?,?,?)").run("a","test","1","old",ts-366*86400);
 let r=await callFixture(env,"me",null,"b");assert.equal(r.data.member.needsPolicy,true);
 r=await callFixture(env,"post",{category:"free",prefix:"normal",title:"test",body:"test"},"b");assert.equal(r.status,403);
 r=await callFixture(env,"consent",{age:true,terms:true,privacy:false,policy:"2026-11-v2"},"b");assert.equal(r.status,400);
 r=await callFixture({...env,COMMUNITY_POLICY_VERSION:"2026-11-v1"},"consent",{age:true,terms:true,privacy:true,policy:"2026-11-v2"},"b");assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(sql.prepare("SELECT policy FROM members WHERE id='b'").get().policy,"2026-11-v2");
 assert.equal(sql.prepare("SELECT count(*) n FROM member_consents WHERE member_id='b' AND policy='2026-11-v2' AND privacy_agreed=1").get().n,1);
 for(const table of ["oauth_states","audit"])assert.equal(sql.prepare("SELECT count(*) n FROM "+table).get().n,0);
 assert.equal(sql.prepare("SELECT count(*) n FROM sessions WHERE hash='expired'").get().n,0);
 r=await callFixture(env,"withdraw",{confirm:"탈퇴"},"b");assert.equal(r.status,200);assert.equal(sql.prepare("SELECT count(*) n FROM member_consents").get().n,0);sql.close();
});

test("traffic daily estimates deduplicate and restrict admin access",async()=>{
 const {sql,env}=fixture(),b={token:"a".repeat(32),page:"diag",source:"fmkorea",device:"mobile",kind:1};
 assert.equal((await callFixture(env,"admin/traffic")).status,401);
 assert.equal((await callFixture(env,"admin/traffic",null,"b")).status,403);
 assert.equal((await callFixture(env,"traffic",{...b,page:"admin"})).status,400);
 assert.equal((await callFixture(env,"traffic",b,"a")).status,200);
 assert.equal((await callFixture(env,"traffic",b)).status,200);
 assert.equal((await callFixture(env,"traffic",b)).status,200);
 assert.equal((await callFixture(env,"traffic",{...b,page:"cards"})).status,200);
 assert.equal((await callFixture(env,"traffic",{...b,kind:0})).status,200);
 const r=await callFixture(env,"admin/traffic?range=7",null,"a");
 assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.days.length,30);
 assert.equal(r.data.days.at(-1).visitors,1);assert.equal(r.data.days.at(-1).views,2);assert.equal(r.data.live,1);assert.equal(r.data.sources[0].label,"fmkorea");assert.equal(r.data.sources[0].n,2);assert.equal(r.data.devices[0].label,"mobile");
 assert.ok(!JSON.stringify(r.data).includes(b.token));
 const row=sql.prepare("SELECT * FROM traffic_events LIMIT 1").get();assert.notEqual(row.visitor,b.token);
 sql.prepare("INSERT INTO traffic_events VALUES(?,?,?,?,?,?,?)").run(row.day-31,row.visitor,row.minute-31*1440,"home","direct","desktop",1);
 await callFixture(env,"admin/traffic?range=30",null,"a");
 assert.equal(sql.prepare("SELECT count(*) n FROM traffic_events WHERE day<?").get(row.day-29).n,0);
 sql.close();
});

test("profile no longer returns or stores optional FC online nickname",async()=>{
 const {sql,env}=fixture();
 sql.prepare("UPDATE members SET game_name=? WHERE id=?").run("legacy-name","b");
 let r=await callFixture(env,"me",null,"b");
 assert.equal(r.status,200,JSON.stringify(r.data));
 assert.equal(Object.hasOwn(r.data.member,"game_name"),false);
 assert.equal(sql.prepare("SELECT game_name FROM members WHERE id='b'").get().game_name,null);
 r=await callFixture(env,"profile",{nickname:"새닉네임",game_name:"ignored",game_name_consent:"yes"},"b");
 assert.equal(r.status,200,JSON.stringify(r.data));
 const m=sql.prepare("SELECT nickname,game_name FROM members WHERE id='b'").get();
 assert.equal(m.nickname,"새닉네임");assert.equal(m.game_name,null);
 sql.close();
});


test("board article navigation does not block on view writes or list refresh",()=>{
 const js=fs.readFileSync(path.join(__dirname,"../site/assets/js/community.js"),"utf8");
 const start=js.indexOf("async function readPost("),end=js.indexOf("function showReply",start),read=js.slice(start,end);
 assert.ok(read.includes('await (preloaded||get("post?id="+id))'));
 assert.ok(read.includes("if(record)void recordView(id)"));
 assert.ok(!read.includes("await recordView"));
 assert.ok(!read.includes("await loadPosts"));
 assert.ok(read.includes("if(seq!==postSeq)return"));
 assert.ok(js.includes('history.pushState(null,"",postURL(id))'));
 assert.ok(js.includes('window.addEventListener("popstate"'));
 assert.ok(js.includes('initialPost=initialId>0?get("post?id="+initialId)'));
});

test("arcade charges once, validates server answers and awards XP once",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"game-status",null,"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.member.rank.points,9);assert.equal(r.data.fee,0);
 r=await callFixture(env,"game-start",{game:"player",fee:0},"a");assert.equal(r.status,200,JSON.stringify(r.data));const id=r.data.round.id;assert.ok(!("answer" in r.data.round.question));
 const qs=JSON.parse(sql.prepare("SELECT questions FROM arcade_rounds WHERE id=?").get(id).questions);
 for(let i=0;i<5;i++){r=await callFixture(env,"game-answer",{id,step:i,answer:qs[i].answer,reward:999},"a");assert.equal(r.status,200,JSON.stringify(r.data))}
 assert.equal(r.data.round.reward,12);assert.equal(r.data.member.rank.points,21);
 r=await callFixture(env,"game-answer",{id,step:4,answer:qs[4].answer},"a");assert.equal(r.data.member.rank.points,21);
 assert.equal((await callFixture(env,"game-start",{game:"penalty",fee:0},"a")).status,409);
 r=await callFixture(env,"game-start",{game:"penalty",fee:2},"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.member.rank.points,19);const paid=r.data.round.id;
 r=await callFixture(env,"game-start",{game:"lifting",fee:2},"a");assert.equal(r.data.round.id,paid);assert.equal(r.data.member.rank.points,19);
 assert.equal((await callFixture(env,"game-answer",{id:paid,step:0,answer:0},"b")).status,404);
 sql.prepare("UPDATE arcade_rounds SET expires=0 WHERE id=?").run(paid);
 r=await callFixture(env,"game-status",null,"a");assert.equal(r.data.member.rank.points,21);assert.equal(r.data.pending,null);assert.equal(r.data.leaderboard[0].score,5);sql.close();
});
test("arcade refuses anonymous, insufficient XP and missing market data before charging",async()=>{
 const {env,sql}=fixture();assert.equal((await callFixture(env,"game-start",{game:"player",fee:0})).status,401);
 assert.equal((await callFixture(env,"game-start",{game:"price",fee:0},"b")).status,503);assert.equal(sql.prepare("SELECT count(*) n FROM arcade_rounds").get().n,0);
 const r=await callFixture(env,"game-start",{game:"player",fee:0},"b");assert.equal(r.status,200);sql.prepare("UPDATE arcade_rounds SET state=1,step=5 WHERE id=?").run(r.data.round.id);
 assert.equal((await callFixture(env,"game-start",{game:"player",fee:2},"b")).status,409);sql.close();
});

test("pixel penalty keeps the keeper direction secret and judges the chosen direction",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"game-start",{game:"penalty",fee:0},"a");assert.equal(r.status,200,JSON.stringify(r.data));const id=r.data.round.id;assert.ok(!("keeper" in r.data.round.question));assert.ok(!("phase" in r.data.round.question));
 const qs=JSON.parse(sql.prepare("SELECT questions FROM arcade_rounds WHERE id=?").get(id).questions);assert.equal(qs.length,5);assert.ok(qs.every(q=>[0,1,2].includes(q.keeper)));
 for(let i=0;i<5;i++){const shot=i===0?qs[i].keeper:(qs[i].keeper+1)%3;r=await callFixture(env,"game-answer",{id,step:i,answer:shot},"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.feedback.keeper,qs[i].keeper);assert.equal(r.data.feedback.correct,i!==0)}
 assert.equal(r.data.round.score,4);assert.equal(r.data.round.reward,8);sql.close();
});

test("endless lifting generates one next ball at a time, accelerates at 5 and 15, and continues past 50",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"game-start",{game:"lifting",fee:0},"a");assert.equal(r.status,200,JSON.stringify(r.data));const id=r.data.round.id;
 const seen=[];
 for(let i=0;i<55;i++){
  const qs=JSON.parse(sql.prepare("SELECT questions FROM arcade_rounds WHERE id=?").get(id).questions);assert.equal(qs.length,1);
  const q=qs[0];seen.push(q);assert.equal(q.v,4);assert.ok(q.landX>=42&&q.landX<=214&&Math.sign(q.landX-q.fromX)===(q.direction===0?-1:1));if(i)assert.equal(q.fromX,seen[i-1].landX);
  sql.prepare("UPDATE arcade_rounds SET issued=? WHERE id=?").run(Date.now()-q.target,id);
  r=await callFixture(env,"game-answer",{id,step:i,answer:q.direction},"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.round.state,0);assert.equal(r.data.round.score,i+1);
 }
 assert.equal(seen[3].tier,"ROOKIE");assert.equal(seen[4].tier,"EXPERT");assert.equal(seen[13].tier,"EXPERT");assert.equal(seen[14].tier,"HYPER");assert.ok(seen[4].target<seen[3].target);assert.ok(seen[14].target<seen[13].target*.8);assert.ok(seen[54].window<seen[14].window);
 r=await callFixture(env,"game-answer",{id,step:55,answer:2},"a");assert.equal(r.status,200);assert.equal(r.data.round.state,1);assert.equal(r.data.round.score,55);assert.equal(r.data.round.reward,100);assert.equal(r.data.member.rank.points,109);
 r=await callFixture(env,"game-answer",{id,step:55,answer:2},"a");assert.equal(r.data.member.rank.points,109);
 r=await callFixture(env,"game-status",null,"a");assert.equal(r.data.leaderboard.find(x=>x.game==="lifting").score,55);sql.close();
});
test("obsolete timed game sessions refund entry fees rather than breaking after an upgrade",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"game-start",{game:"penalty",fee:0},"a");assert.equal(r.status,200);sql.prepare("UPDATE arcade_rounds SET questions=?,fee=2 WHERE id=?").run(JSON.stringify([{phase:0}]),r.data.round.id);
 r=await callFixture(env,"game-status",null,"a");assert.equal(r.status,200);assert.equal(r.data.pending,null);assert.equal(r.data.member.rank.points,9);sql.close();
});

test("unlimited practice after five reward rounds never spends XP or awards XP or ranking",async()=>{
 const {env,sql}=fixture(),day=Math.floor((Math.floor(Date.now()/1000)+32400)/86400);
 assert.equal((await callFixture(env,"game-status",null,"a")).status,200);
 const insert=sql.prepare("INSERT INTO arcade_rounds(id,member_id,game,day,created,expires,issued,questions,fee,state,reward,score) VALUES(?,?,?,?,0,0,0,'[]',0,1,2,1)");
 for(let i=0;i<5;i++)insert.run("reward"+i,"a","player",day);
 let r=await callFixture(env,"game-status",null,"a");assert.equal(r.status,200);assert.equal(r.data.used,5);const xp=r.data.member.rank.points;
 assert.equal((await callFixture(env,"game-start",{game:"player",fee:2},"a")).status,409);
 for(let n=0;n<3;n++){
  r=await callFixture(env,"game-start",{game:"player",fee:0,practice:true},"a");assert.equal(r.status,200,JSON.stringify(r.data));const id=r.data.round.id;assert.equal(r.data.round.practice,true);assert.equal(r.data.used,5);assert.equal(r.data.member.rank.points,xp);
  const qs=JSON.parse(sql.prepare("SELECT questions FROM arcade_rounds WHERE id=?").get(id).questions);
  for(let i=0;i<5;i++){r=await callFixture(env,"game-answer",{id,step:i,answer:qs[i].answer,practice:false,reward:999},"a");assert.equal(r.status,200,JSON.stringify(r.data))}
  assert.equal(r.data.round.score,5);assert.equal(r.data.round.reward,0);assert.equal(r.data.round.fee,0);assert.equal(r.data.member.rank.points,xp);assert.equal(r.data.used,5);
 }
 r=await callFixture(env,"game-status",null,"a");assert.equal(r.data.leaderboard[0].score,1);assert.equal(r.data.used,5);assert.equal(sql.prepare("SELECT count(*) n FROM arcade_rounds").get().n,6);sql.close();
});

test("directional lifting rejects opposite direction even at the exact contact time and rejects early taps",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"game-start",{game:"lifting",fee:0,practice:true},"a");assert.equal(r.status,200,JSON.stringify(r.data));let id=r.data.round.id,q=r.data.round.question;
 assert.equal(q.v,4);assert.ok([0,1].includes(q.direction));assert.equal(q.fromX,128);
 sql.prepare("UPDATE arcade_rounds SET issued=? WHERE id=?").run(Date.now()-q.target,id);
 r=await callFixture(env,"game-answer",{id,step:0,answer:1-q.direction},"a");assert.equal(r.status,200);assert.equal(r.data.feedback.correct,false);assert.equal(r.data.round.state,1);assert.equal(r.data.round.score,0);assert.equal(r.data.round.reward,0);
 r=await callFixture(env,"game-start",{game:"lifting",fee:0,practice:true},"a");assert.equal(r.status,200);id=r.data.round.id;q=r.data.round.question;
 sql.prepare("UPDATE arcade_rounds SET issued=? WHERE id=?").run(Date.now(),id);
 r=await callFixture(env,"game-answer",{id,step:0,answer:q.direction},"a");assert.equal(r.status,200);assert.equal(r.data.feedback.correct,false);assert.equal(r.data.round.state,1);assert.equal(r.data.member.rank.points,9);assert.equal(r.data.used,0);
 sql.close();
});
test("directional lifting preserves both fee and XP when obsolete in-flight rounds are refunded",async()=>{
 const {env,sql}=fixture();
 let r=await callFixture(env,"game-start",{game:"lifting",fee:0},"a");assert.equal(r.status,200);const id=r.data.round.id;
 sql.prepare("UPDATE arcade_rounds SET questions=?,fee=2 WHERE id=?").run(JSON.stringify([{v:2,target:1800,window:460}]),id);
 r=await callFixture(env,"game-status",null,"a");assert.equal(r.status,200);assert.equal(r.data.pending,null);assert.equal(r.data.member.rank.points,9);
 sql.close();
});

test("endless lifting reward milestones and unlimited practice remain server-authoritative",async()=>{
 const {env,sql}=fixture();let r=await callFixture(env,"game-status",null,"a");assert.equal(r.status,200);
 const day=Math.floor((Math.floor(Date.now()/1000)+32400)/86400);
 // Each synthetic record has one currently active ball, with a previously verified score.
 const tiers=[[4,8],[5,12],[10,20],[15,35],[20,50],[30,70],[50,100],[1000,100]];
 const q={v:4,choices:["왼쪽","오른쪽","놓침"],direction:0,target:500,window:100,fromX:128,landX:60};
 let expected=9;
 for(const [score,reward] of tiers){
  const id=(score.toString(16)).padStart(64,"0"),ts=Math.floor(Date.now()/1000);
  sql.prepare("INSERT INTO arcade_rounds(id,member_id,game,day,created,expires,issued,questions,step,score,fee) VALUES(?,?,?,?,?,?,?,?,?,?,0)").run(id,"a","lifting",day,ts,ts+600,Date.now(),JSON.stringify([q]),score,score);
  r=await callFixture(env,"game-answer",{id,step:score,answer:2},"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.round.reward,reward);expected+=reward;assert.equal(r.data.member.rank.points,expected);
 }
 r=await callFixture(env,"game-start",{game:"lifting",fee:0,practice:true},"a");assert.equal(r.status,200);const id=r.data.round.id;
 sql.prepare("UPDATE arcade_rounds SET step=100,score=100 WHERE id=?").run(id);
 r=await callFixture(env,"game-answer",{id,step:100,answer:2},"a");assert.equal(r.status,200);assert.equal(r.data.round.reward,0);assert.equal(r.data.member.rank.points,expected);sql.close();
});

test("traffic records SPA navigation and activity on the current menu without duplicate initial view",()=>{
 const vm=require("node:vm"),code=fs.readFileSync(path.join(__dirname,"../site/assets/js/traffic.js"),"utf8"),events={},sent=[],store=new Map();let interval;
 const document={visibilityState:"visible",referrer:"",querySelector:()=>null,addEventListener:(name,fn)=>{events[name]=fn}};
 const sandbox={location:{protocol:"https:",pathname:"/",hostname:"fifagosu.com",search:""},navigator:{userAgent:"iPhone"},window:{},document,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},crypto:{getRandomValues:x=>x.fill(7)},fetch:(url,o)=>{sent.push(JSON.parse(o.body));return Promise.resolve({})},setInterval:fn=>{interval=fn},Date,URL,URLSearchParams};
 vm.runInNewContext(code,sandbox);events["fg:view"]({detail:"home"});events["fg:view"]({detail:"diag"});events["fg:view"]({detail:"diag"});events["fg:view"]({detail:"sim"});
 document.visibilityState="hidden";events["fg:view"]({detail:"cards"});document.visibilityState="visible";events.visibilitychange();
 assert.deepEqual(sent.filter(x=>x.type==="page").map(x=>[x.page,x.kind]),[["home",1],["diag",1],["sim_win",1],["cards",1]]);assert.equal(new Set(sent.map(x=>x.token)).size,1);assert.equal(sent[1].device,"mobile");assert.ok(interval);
});


test("operations metrics aggregate anonymous outcomes, reject extra fields and require admin",async()=>{const {env,sql}=fixture();const b={feature:"diag_manager",outcome:"ok",ms:500};assert.equal((await callFixture(env,"ops-event",b)).status,200);assert.equal((await callFixture(env,"ops-event",b)).status,200);assert.equal((await callFixture(env,"ops-event",{...b,nickname:"not-stored"})).status,400);assert.equal((await callFixture(env,"ops-event",b,"a")).status,200);assert.equal((await callFixture(env,"admin/ops",null,"b")).status,403);const r=await callFixture(env,"admin/ops?range=1",null,"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.rows[0].n,2);assert.equal(r.data.rows[0].total_ms,1000);assert.equal(r.data.database,"ok");assert.equal(sql.prepare("SELECT count(*) n FROM ops_counts").get().n,1);});


test("operations layout separates status and wraps long mobile metrics",()=>{const js=fs.readFileSync(path.join(__dirname,"../site/assets/js/community.js"),"utf8"),css=fs.readFileSync(path.join(__dirname,"../site/assets/css/community.css"),"utf8");assert.ok(js.includes('class="fc-ops-detail"'));assert.ok(js.includes('class="fc-ops-line"'));assert.match(css,/\.fc-ops-state\{[^}]*white-space:normal/);assert.match(css,/\.fc-ops-line\{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);});

test("live chat broadcasts without DB history; only authenticated, signed reports persist",async()=>{
 const {env,sql}=fixture(),{onRequest}=await load(),sent=[],seen=new Set();
 env.CHAT_HUB={idFromName:x=>x,get:()=>({fetch:async(url,o)=>{const e=JSON.parse(o.body);if(e.type==="message"){if(seen.has(e.message.author))return new Response(null,{status:429});seen.add(e.message.author)}sent.push(e);return new Response(null,{status:204})}})};
 const req=(p,body,who)=>onRequest({request:new Request(origin+"/api/community/"+p,{...(body===undefined?{}:{method:"POST",body:JSON.stringify(body)}),headers:{Origin:origin,"Content-Type":"application/json","CF-Connecting-IP":"192.0.2.1",...(who?{Cookie:"fg_session="+who.repeat(64)}:{})}}),env});
 assert.equal((await req("live-chat/send",{body:"hello"})).status,401);
 const first=await req("live-chat/send",{body:"hello"},"b");assert.equal(first.status,200);const message=(await first.json()).message;
 assert.equal(sent[0].message.body,"hello");assert.equal(message.grade,0);assert.equal("author_subject" in message,false);
 assert.equal((await req("live-chat/send",{body:"spam"},"b")).status,429);
 const chat=await (await req("live-chat")).json();assert.equal(chat.version,2);assert.equal("rows" in chat,false);
 assert.equal(sql.prepare("SELECT count(*) n FROM live_chat").get().n,0);assert.equal(sql.prepare("SELECT count(*) n FROM reported_chat").get().n,0);
 assert.equal((await req("live-chat/report",{message:{...message,body:"forged"}},"a")).status,403);
 assert.equal((await req("live-chat/report",{message:{...message,grade:13}},"a")).status,403);
 assert.equal((await req("live-chat/report",{message},"b")).status,400);
 assert.equal((await req("live-chat/report",{message},"a")).status,200);
 assert.equal((await req("live-chat/report",{message},"a")).status,200);
 assert.equal(sql.prepare("SELECT count(*) n FROM reported_chat").get().n,1);
 assert.equal(sql.prepare("SELECT count(*) n FROM reported_chat_votes").get().n,1);
 assert.equal((await req("contact/send",{kind:"bug",body:"private issue",page:"/"})).status,200);
 assert.equal((await req("contact/send",{kind:"suggestion",body:"member issue",page:"/"},"b")).status,200);
 assert.equal((await req("admin/social",undefined,"b")).status,403);
 assert.equal((await req("contact/mine")).status,401);
 const mine=await (await req("contact/mine",undefined,"b")).json();assert.equal(mine.rows.length,1);assert.equal(mine.rows[0].body,"member issue");
 const admin=await (await req("admin/social",undefined,"a")).json();assert.equal(admin.unread,2);assert.equal(admin.chat.length,1);assert.equal(admin.chat[0].reports,1);
 assert.equal((await req("admin/contact",{id:mine.rows[0].id,status:"done",reply:"fixed"},"a")).status,200);
 assert.equal((await (await req("contact/mine",undefined,"b")).json()).rows[0].reply,"fixed");
 assert.equal((await req("admin/live-chat",{id:message.id,hidden:true},"a")).status,200);
 assert.deepEqual((await (await req("live-chat")).json()).hidden,[message.id]);
 assert.equal(sent.at(-1).type,"moderation");
});

test("point gifts are atomic, private, capped and idempotent; admin adjustments are audited",async()=>{
 const {env,sql}=fixture();
 const send=(who,nickname,amount,request_id=crypto.randomUUID())=>callFixture(env,"points/gift",{nickname,amount,request_id},who);
 const id=crypto.randomUUID();assert.equal((await send("","테스트회원",1)).status,401);
 assert.equal((await send("a","피파고수",1)).status,400);
 assert.equal((await send("b","피파고수",1)).status,409);
 assert.equal((await send("a","테스트회원",501)).status,400);
 let r=await send("a","테스트회원",5,id);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.rank.points,4);
 r=await send("a","테스트회원",5,id);assert.equal(r.status,200);assert.equal(r.data.rank.points,4);
 assert.equal((await send("a","테스트회원",4,id)).status,409);
 assert.equal((await send("a","테스트회원",5)).status,409);
 assert.equal((await callFixture(env,"me",null,"b")).data.member.rank.points,5);
 r=await callFixture(env,"points/history",null,"b");assert.equal(r.data.rows[0].delta,5);assert.equal(r.data.rows[0].nickname,"피파고수");assert.ok(!("sender" in r.data.rows[0]));
 assert.equal((await callFixture(env,"points/history")).status,401);
 const adjustment={id:"b",amount:2000,reason:"test grant",request_id:crypto.randomUUID()};
 assert.equal((await callFixture(env,"admin/points",adjustment,"b")).status,403);
 r=await callFixture(env,"admin/points",adjustment,"a");assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.rank.points,2005);
 assert.equal((await callFixture(env,"admin/points",adjustment,"a")).data.rank.points,2005);
 assert.equal(sql.prepare("SELECT count(*) n FROM audit WHERE action='point-adjust'").get().n,1);
 assert.equal((await send("b","피파고수",500)).status,200);assert.equal((await send("b","피파고수",500)).status,200);assert.equal((await send("b","피파고수",1)).status,409);
 r=await callFixture(env,"admin/points",{...adjustment,amount:-1001,request_id:crypto.randomUUID()},"a");assert.equal(r.status,200);assert.equal(r.data.rank.points,4);
 assert.equal((await callFixture(env,"admin/points",{...adjustment,amount:-5,request_id:crypto.randomUUID()},"a")).status,409);
 assert.equal((await callFixture(env,"admin/member-detail?id=b",null,"b")).status,403);
 r=await callFixture(env,"admin/member-detail?id=b",null,"a");assert.equal(r.status,200);assert.equal(r.data.member.rank.points,4);assert.ok(!("subject" in r.data.member));
 assert.equal((await callFixture(env,"admin/member-search?q=테스트",null,"a")).data.rows.length,1);
 assert.equal((await callFixture(env,"admin/member-sessions",{id:"b",reason:"test"}, "a")).status,200);
 assert.equal((await callFixture(env,"points/history",null,"b")).status,401);
 sql.close();
});
test("withdrawal never refunds sent points or erases remaining member gift balance",async()=>{
 const {env,sql}=fixture();let r=await callFixture(env,"points/gift",{nickname:"테스트회원",amount:5,request_id:crypto.randomUUID()},"a");assert.equal(r.status,200);
 r=await callFixture(env,"withdraw",{confirm:"탈퇴"},"a");assert.equal(r.status,200);
 r=await callFixture(env,"me",null,"b");assert.equal(r.data.member.rank.points,5);
 r=await callFixture(env,"points/history",null,"b");assert.equal(r.data.rows[0].nickname,"탈퇴 회원");assert.equal(r.data.rows[0].delta,5);
 sql.close();
});


test("traffic v2 counts same-minute page visits separately, deduplicates event retry and separates entries and actions",async()=>{
 const {env,sql}=fixture(),base={v:2,token:"a".repeat(32),session:"b".repeat(32),page:"diag",source:"inven",device:"mobile",kind:1,type:"page",entry:true,feature:"",seconds:0};
 const hit=async (n,patch={})=>callFixture(env,"traffic",{...base,event:n.toString(16).padStart(32,"0"),...patch});
 assert.equal((await hit(1)).status,200);assert.equal((await hit(1)).status,200);
 assert.equal((await hit(2,{entry:false})).status,200);
 assert.equal((await hit(3,{session:"c".repeat(32),source:"fmkorea"})).status,200);
 assert.equal((await hit(4,{kind:0,type:"action",entry:false,feature:"diag_ranker"})).status,200);
 assert.equal((await hit(5,{kind:0,type:"active",entry:false,seconds:20})).status,200);
 assert.equal((await hit(6,{kind:0,type:"action",entry:false,feature:"nickname"})).status,400);
 const r=await callFixture(env,"admin/traffic?range=1",null,"a");assert.equal(r.status,200,JSON.stringify(r.data));const day=r.data.days.at(-1);
 assert.equal(day.visitors,1);assert.equal(day.views,3);assert.equal(day.entries,2);assert.equal(day.actions,1);assert.equal(r.data.sessions.n,2);assert.equal(r.data.sessions.seconds,20);assert.equal(r.data.sessions.bounced,1);assert.equal(r.data.features[0].label,"diag_ranker");
 assert.equal(sql.prepare("SELECT count(*) n FROM traffic_events_v2").get().n,5);sql.close();
});


test("login consent button responds to all three checks and permits retry after a failed request",async()=>{
 const vm=require("node:vm"),src=fs.readFileSync(path.join(__dirname,"../site/assets/js/community.js"),"utf8");
 const code=src.slice(src.indexOf("let signInBusy=false;"),src.indexOf('$("fcProfileForm").onsubmit'));
 const nodes=Object.fromEntries(["fcAge","fcTerms","fcPrivacy","fcSignIn","fcSignInHint"].map(id=>[id,{checked:false,disabled:false,addEventListener(name,fn){this[name]=fn}}]));
 let fails=true,requests=0,destination="";
 const sandbox={$:id=>nodes[id],policy:"2026-11-v2",member:null,status:()=>{},window:{addEventListener(){}},location:{assign:u=>{destination=u}},act:f=>async()=>{try{await f()}catch{}},post:async(path,body)=>{assert.equal(path,"login");assert.ok(body.age&&body.terms&&body.privacy);requests++;if(fails)throw Error("temporary");return {url:"https://accounts.google.com/"}}};
 vm.runInNewContext(code,sandbox);
 assert.equal(nodes.fcSignIn.disabled,true);
 for(const id of ["fcAge","fcTerms"]){nodes[id].checked=true;nodes[id].change();assert.equal(nodes.fcSignIn.disabled,true)}
 nodes.fcPrivacy.checked=true;nodes.fcPrivacy.change();assert.equal(nodes.fcSignIn.disabled,false);
 await nodes.fcSignIn.onclick();assert.equal(requests,1);assert.equal(nodes.fcSignIn.disabled,false);
 nodes.fcTerms.checked=false;nodes.fcTerms.change();assert.equal(nodes.fcSignIn.disabled,true);
 await nodes.fcSignIn.onclick();assert.equal(requests,1);
 nodes.fcTerms.checked=true;nodes.fcTerms.change();fails=false;await nodes.fcSignIn.onclick();assert.equal(requests,2);assert.equal(destination,"https://accounts.google.com/");
 assert.ok(src.includes('if(screen==="mypage"){if(!member||member.needsPolicy&&!member.suspended){$("fcLogin").hidden=false;syncSignIn()'));
});


test("install captures native prompt early, calls it on click and hides in standalone",async()=>{
 const vm=require("node:vm"),code=fs.readFileSync(path.join(__dirname,"../site/assets/js/install.js"),"utf8");
 const buttons=[{hidden:true,addEventListener(k,fn){this[k]=fn}},{hidden:true,addEventListener(k,fn){this[k]=fn}}],events={},mode={matches:false,addEventListener(k,fn){this[k]=fn}},help={},dialog={open:false,showModal(){this.open=true}};
 const doc={readyState:"loading",addEventListener(k,fn){events[k]=fn},querySelectorAll:()=>buttons,getElementById:id=>id==="fgInstallHelp"?help:dialog};
 vm.runInNewContext(code,{navigator:{userAgent:"Chrome/130 Safari/537.36",platform:"Win32"},location:{origin:"https://fifagosu.com"},matchMedia:()=>mode,document:doc,window:{addEventListener:(k,fn)=>events[k]=fn}});
 let prompted=false;events.beforeinstallprompt({preventDefault(){},async prompt(){prompted=true},userChoice:Promise.resolve({outcome:"accepted"})});
 events.DOMContentLoaded();assert.equal(buttons[0].hidden,false);await buttons[0].click();assert.ok(prompted);assert.equal(buttons[0].hidden,true);assert.equal(dialog.open,false);
 mode.matches=true;mode.change();assert.equal(buttons[1].hidden,true);
});
test("install manual fallback is available without a native prompt",async()=>{
 const vm=require("node:vm"),code=fs.readFileSync(path.join(__dirname,"../site/assets/js/install.js"),"utf8"),button={hidden:true,addEventListener(k,fn){this[k]=fn}},help={},dialog={open:false,showModal(){this.open=true}};
 vm.runInNewContext(code,{navigator:{userAgent:"Chrome/130"},location:{origin:"https://fifagosu.com"},matchMedia:()=>({matches:false,addEventListener(){}}),document:{readyState:"complete",querySelectorAll:()=>[button],getElementById:id=>id==="fgInstallHelp"?help:dialog},window:{addEventListener(){}}});
 assert.equal(button.hidden,false);await button.click();assert.ok(dialog.open);assert.match(help.textContent,/Chrome/);
});

test("squad assets enforce authentication, isolate records and delete on withdrawal", async () => {
 const {sql,env}=fixture();
 const a=await import("../functions/api/community/_assets.mjs");
 const db=env.COMMUNITY_DB;
 assert.equal((await callFixture(env,"assets")).status,401);
 assert.equal((await callFixture(env,"assets/daily",{})).status,403);
 await a.migrate(db);
 const day=a.kstDay();
 const cards=Array.from({length:11},(_,i)=>({id:1000000+i,grade:2,pos:i,price:null}));
 const fixtureFetch = (missing, id=0) => {
   const old=globalThis.fetch;
   globalThis.fetch=async url=>{
     const p=new URL(url).pathname;
     assert.match(p,/^\/data\/assets-market\//);
     const bucket=Number(p.split("/").at(-1).split(".")[0]);
     return Response.json({date:day,cards:Object.fromEntries(cards.filter(c=>c.id%200===bucket).map(c=>[
       c.id, [String(c.id), "시즌", null, c.id===missing?null:100+c.pos+id, null, null]
     ]).concat([[1000200,["신규","시즌",null,500]]]))});
   };
   return old;
 };
 const context={db,url:origin,nexon:async p=>{
   if(p.startsWith("/fconline/v1/id?"))return Response.json({ouid:"club"});
   if(p.includes("user/basic"))return Response.json({nickname:"구단주"});
   if(p.includes("user/match"))return Response.json(["abcdef0123456789"]);
   const suffix=context.second ? "02" : "01";
   return Response.json({matchDate:"2026-12-"+suffix+"T12:00:00+09:00",matchInfo:[{
     ouid:"club",matchDetail:{matchEndType:0,matchResult:"승"},player:cards.map((c,i)=>({
       spId:context.second&&i===0?1000200:c.id,spPosition:c.pos,spGrade:c.grade
     })).concat([{spId:9,spPosition:28,spGrade:8}])
   }]});
 }};
 const oldFetch=fixtureFetch(1000001);
 try {
   await a.writeAssets(context,"a",{action:"link",nickname:"구단주",confirmed:true});
   let result=(await callFixture(env,"assets",null,"a")).data;
   assert.equal(result.history[0].cards.length,11);
   assert.equal(result.history[0].cards[1].price,null);
   assert.equal(result.peak,null);
   assert.equal(result.costs.find(c=>c.card_key==="1000000:2").initial_price,100);
   assert.equal((await callFixture(env,"assets",null,"b")).data.history.length,0);
   await callFixture(env,"assets",{action:"paid",card:"1000000:2",paid:450},"a");
   await callFixture(env,"assets",{action:"paid",card:"1000000:2",paid:999},"b");
   await assert.rejects(a.refresh(context,"a"),e=>e.status===429);
   sql.exec("UPDATE asset_clubs SET retry_at=0");
   fixtureFetch(null,10);
   context.second=true;
   await a.refresh(context,"a");
   result=(await callFixture(env,"assets",null,"a")).data;
   assert.equal(result.history.length,1);
   assert.equal(result.history[0].cards[0].id,1000200);
   assert.equal(result.changes[0].comparison.swaps,"400");
   assert.equal(result.changes[0].comparison.market,"90");
   assert.equal(result.changes[0].comparison.heldCount,9);
   assert.equal(result.costs.find(c=>c.card_key==="1000000:2").paid,450);
   assert.equal(result.costs.find(c=>c.card_key==="1000000:2").initial_price,100);
   assert.ok(result.peak);
   assert.equal((await callFixture(env,"withdraw",{confirm:"탈퇴"},"a")).status,200);
   assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM asset_days").get().n,0);
 } finally { globalThis.fetch=oldFetch; }
});

test("Kakao reporting requires admin or scheduled identity and rejects cross-site settings",async()=>{
 const {env}=fixture();
 assert.equal((await callFixture(env,"admin/kakao",null,"b")).status,403);
 assert.equal((await callFixture(env,"ops/kakao/daily",{})).status,403);
 const {onRequest}=await load();
 const r=await onRequest({env,request:new Request(origin+"/api/community/admin/kakao/settings",{
  method:"POST",headers:{Cookie:"fg_session="+"a".repeat(64),Origin:"https://other.test","Content-Type":"application/json"},body:"{}"
 })});
 assert.equal(r.status,403);
});

test("Kakao report compares complete KST days, rotates encrypted refresh tokens, and fails closed on a D1 error",async t=>{
 const {sql,env}=fixture();
 const db=env.COMMUNITY_DB;
 db.batch=async statements=>Promise.all(statements.map(async statement=>({success:true,...await statement.all()})));
 Object.assign(env,{KAKAO_REST_KEY:"key",KAKAO_CLIENT_SECRET:"secret",KAKAO_TOKEN_KEY:"12".repeat(32)});
 const {connectKakao,deliverKakao}=await import("../functions/api/community/_kakao-ops.mjs");
 const day=Math.floor((Date.now()/1000+32400)/86400)-1;
 const messages=[],refreshes=[];
 t.mock.method(globalThis,"fetch",async (url,{body,redirect})=>{
  assert.equal(redirect,"manual");
  if(url==="https://kauth.kakao.com/oauth/token"){
   const params=new URLSearchParams(body);
   if(params.get("grant_type")==="authorization_code")return Response.json({access_token:"access",refresh_token:"refresh-first",scope:"talk_message"});
   refreshes.push(params.get("refresh_token"));
   return Response.json({access_token:"access",refresh_token:"refresh-rotated"});
  }
  assert.equal(url,"https://kapi.kakao.com/v2/api/talk/memo/default/send");
  messages.push(JSON.parse(body.get("template_object")).text);
  return Response.json({result_code:0});
 });
 assert.equal((await deliverKakao(db,env)).status,"disabled");
 await connectKakao(db,env,"code");
 assert.notEqual(sql.prepare("SELECT token FROM kakao_ops").get().token,"refresh-first");
 assert.equal((await callFixture(env,"admin/kakao/settings",{daily:true,members:false,feedback:false,errors:false},"a")).status,200);
 assert.equal((await callFixture(env,"admin/traffic",null,"a")).status,200);
 sql.prepare("INSERT INTO traffic_events VALUES(?, 'shared', 1, 'home', 'direct', 'desktop', 1)").run(day);
 const add=sql.prepare("INSERT INTO traffic_events_v2 VALUES(?,?,?,'session',1,'home','direct','desktop','page',1,'',0)");
 add.run(day,"shared","event1");
 add.run(day,"another","event2");
 add.run(day-1,"previous","event3");
 add.run(day+1,"today","event4");

 assert.equal((await deliverKakao(db,env)).status,"sent");
 assert.match(messages[0],/^📊 피파고수 일일 보고\n\d{4}년 \d{1,2}월 \d{1,2}일\([일월화수목금토]\)\n/);
 assert.match(messages[0],/고유 방문자 2명\n조회수\(PV\) 3회/);
 assert.match(messages[0],/전전일 대비\n방문 ▲1 \(100%\) · 조회 ▲2 \(200%\)/);
 assert.match(messages[0],/유입 직접 2/);
 assert.match(messages[0],/인기 메뉴 홈 3/);
 assert.equal((await deliverKakao(db,env)).status,"already_sent");
 assert.equal((await callFixture(env,"admin/kakao/settings",{daily:false,members:false,feedback:false,errors:false},"a")).status,200);
 const sentBefore=sql.prepare("SELECT sent FROM kakao_ops").get().sent;
 assert.equal((await callFixture(env,"admin/kakao/test",{},"a")).status,200);
 assert.equal(messages[1],messages[0].replace("📊 ","[테스트] "));
 assert.equal(sql.prepare("SELECT sent FROM kakao_ops").get().sent,sentBefore);
 assert.equal((await callFixture(env,"admin/kakao/settings",{daily:true,members:false,feedback:false,errors:false},"a")).status,200);
 assert.deepEqual(refreshes,["refresh-first","refresh-rotated"]);
 assert.equal(messages.length,2);

 sql.exec("UPDATE kakao_ops SET sent=NULL; DROP TABLE traffic_events_v2");
 await assert.rejects(deliverKakao(db,env),{status:503});
 assert.equal(messages.length,2);
 assert.equal(sql.prepare("SELECT sent FROM kakao_ops").get().sent,null);
});


test("AdSense report is administrator only and missing credentials never masquerade as zero revenue",async()=>{
 const {env,sql}=fixture();
 assert.equal((await callFixture(env,"admin/adsense?range=1")).status,401);
 assert.equal((await callFixture(env,"admin/adsense?range=1",null,"b")).status,403);
 const result=await callFixture(env,"admin/adsense?range=1",null,"a");
 assert.equal(result.status,200);assert.equal(result.data.status,"not_configured");assert.equal(result.data.views,undefined);assert.equal(result.data.earnings,undefined);sql.close();
});
test("preview and marked production QA visits do not transmit traffic",()=>{
 const vm=require("node:vm"),code=fs.readFileSync(path.join(__dirname,"../site/assets/js/traffic.js"),"utf8");
 for(const [hostname,search] of [["renewal.fifagosu.pages.dev",""],["fifagosu.com","?fg-test=1"]]){
  const sandbox={location:{protocol:"https:",hostname,search},window:{sessionStorage:{setItem(){},getItem(){return null}}},URLSearchParams,fetch(){assert.fail("QA traffic transmitted")}};
  vm.runInNewContext(code,sandbox);
 }
});


test("advertising analysis requires admin and exposes no invented figures before setup",async()=>{
 const {env,sql}=fixture();
 assert.equal((await callFixture(env,"admin/adsense?range=analysis")).status,401);
 assert.equal((await callFixture(env,"admin/adsense?range=analysis",null,"b")).status,403);
 const result=await callFixture(env,"admin/adsense?range=analysis",null,"a");
 assert.equal(result.status,200);assert.equal(result.data.status,"not_configured");assert.equal(result.data.days,undefined);assert.equal(result.data.month,undefined);sql.close();
});

test("official AdSense reports with no activity may omit totals and row counts",async t=>{
 const {env,sql}=fixture();
 t.after(()=>sql.close());
 Object.assign(env,{ADSENSE_ACCOUNT_ID:"pub-1",ADSENSE_CLIENT_ID:"client",ADSENSE_CLIENT_SECRET:"secret",ADSENSE_REFRESH_TOKEN:"refresh"});
 const endDate={year:2026,month:12,day:16};
 const request=t.mock.method(globalThis,"fetch",async url=>{
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"access"});
  const reportUrl=new URL(url);
  assert.equal(reportUrl.hostname,"adsense.googleapis.com");
  assert.equal(reportUrl.searchParams.get("currencyCode"),"KRW");
  const daily=reportUrl.searchParams.get("dimensions")==="DATE";
  const headers=[
   {name:"PAGE_VIEWS",type:"METRIC_TALLY"},
   {name:"ESTIMATED_EARNINGS",type:"METRIC_CURRENCY",currencyCode:"KRW"}
  ];
  if(daily)headers.unshift({name:"DATE",type:"DIMENSION"});
  const startDate=daily?{year:2026,month:10,day:16}:endDate;
  return Response.json({headers,startDate,endDate});
 });
 const today=await callFixture(env,"admin/adsense?range=1",null,"a");
 assert.equal(today.status,200);
 assert.equal(today.data.status,"ok");
 assert.equal(today.data.views,0);
 assert.equal(today.data.earnings,0);
 assert.equal(today.data.rpm,null);
 const analysis=await callFixture(env,"admin/adsense?range=analysis",null,"a");
 assert.equal(analysis.status,200);
 assert.equal(analysis.data.status,"ok");
 assert.equal(analysis.data.days.length,62);
 assert.deepEqual(analysis.data.days.at(-1),{day:"2026-12-16",views:0,earnings:0,rpm:null});
 assert.equal(analysis.data.month.total,0);
 assert.equal(request.mock.callCount(),5);
});

test("board autopost requires the scheduler and exposes the internal author through posts", async () => {
  const {sql, env} = fixture();
  const {boardSchedule, publishBoardPost} = await import("../functions/api/community/_board-autopost.mjs");
  try {
    assert.equal((await callFixture(env, "ops/board-autopost", {}, "a")).status, 403);
    const days = Array.from({length: 366}, (_, i) => 20800 + i);
    for (const day of days) {
      const base = day * 86400 - 3600;
      const slots = boardSchedule(day);
      const daytime = slots.filter(slot => slot < base + 17 * 3600);
      const night = slots.length - daytime.length;
      assert.ok(night === 1 || night === 2);
      for (let i = 1; i < daytime.length; i++) {
        assert.ok(daytime[i] - daytime[i - 1] >= 3600 && daytime[i] - daytime[i - 1] <= 7200);
      }
    }
    const [time] = boardSchedule(days[0]);
    const next = time + 7100;
    const first = await publishBoardPost(env.COMMUNITY_DB, "free", {time});
    assert.equal(first.status, "posted");
    assert.equal((await publishBoardPost(env.COMMUNITY_DB, "free", {time})).status, "waiting");
    assert.equal((await publishBoardPost(env.COMMUNITY_DB, "pack", {time: next})).status, "posted");
    const authors = sql.prepare("SELECT id, nickname FROM automated_board_accounts ORDER BY created").all();
    assert.equal(authors.length, 2);
    assert.notEqual(authors[0].id, authors[1].id);
    assert.notEqual(authors[0].nickname, authors[1].nickname);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM members").get().n, 2);
    const post = await callFixture(env, "post?id=" + first.id);
    assert.equal(post.status, 200);
    assert.equal(post.data.post.nickname, authors[0].nickname);
    assert.equal(post.data.post.automated, true);
    assert.ok(Array.isArray(post.data.related));
    const search = await callFixture(env, "posts?category=free&search=author&q=" + encodeURIComponent(authors[0].nickname));
    assert.equal(search.status, 200);
    assert.equal(search.data.posts[0]?.id, first.id);
    assert.equal(Object.hasOwn(post.data.post, "automatedMembers"), false);
    assert.equal(Object.hasOwn(search.data.posts[0], "automatedMembers"), false);
    assert.equal((await callFixture(env, "admin/member-search", null, "b")).status, 403);
    const admin = await callFixture(env, "admin/member-search?q=" + encodeURIComponent(authors[0].nickname), null, "a");
    assert.equal(admin.status, 200);
    assert.equal(admin.data.rows.length, 0);
    assert.deepEqual(admin.data.automatedMembers.map(x => x.post_id), [first.id]);
  } finally {
    sql.close();
  }
});

test("scheduled comments reuse another post author or create a separate writing account", async () => {
  const {sql, env} = fixture();
  const {boardCommentTimes, publishBoardComment} = await import("../functions/api/community/_board-autocomment.mjs");
  const originalRandom = Math.random;
  const created = 1797408000;
  const newPost = (title, time, label) => {
    const id = Array.from({length: 100}, (_, i) => label + i).find(id => boardCommentTimes(id, time).length === 1);
    assert.ok(id);
    const result = sql.prepare("INSERT INTO posts(category,prefix,title,body,created) VALUES('free','normal',?,'테스트',?)").run(title, time);
    sql.prepare("INSERT INTO automated_board_accounts(id,nickname,slot,created,post_id) VALUES(?,?,?,?,?)").run(id, label, time, time, result.lastInsertRowid);
    return {id: Number(result.lastInsertRowid), author: id, due: boardCommentTimes(id, time)[0]};
  };
  try {
    assert.equal((await callFixture(env, "posts")).status, 200);
    const source = newPost("공경 한판만이 제일 어려움", created - 86400, "source");
    const first = newPost("재료비 보고 창닫음", created, "target");
    Math.random = () => 0.1;
    assert.equal((await publishBoardComment(env.COMMUNITY_DB, {time: first.due})).status, "commented");
    assert.equal((await publishBoardComment(env.COMMUNITY_DB, {time: first.due})).status, "waiting");
    const stored = sql.prepare("SELECT account_id FROM automated_board_comment_runs WHERE post_id=?").get(first.id);
    assert.equal(stored.account_id, source.author);

    const second = newPost("골대쪽으로 공가는 순간", created + 86400, "second");
    Math.random = () => 0.8;
    assert.equal((await publishBoardComment(env.COMMUNITY_DB, {time: second.due})).status, "commented");
    const newAuthor = sql.prepare("SELECT a.nickname,a.post_id,a.slot FROM automated_board_comment_runs r JOIN automated_board_accounts a ON a.id=r.account_id WHERE r.post_id=?").get(second.id);
    assert.equal(newAuthor.post_id, null);
    assert.ok(newAuthor.slot < 0);
    const comments = await callFixture(env, "post?id=" + second.id);
    assert.equal(comments.status, 200);
    assert.equal(comments.data.comments[0]?.nickname, newAuthor.nickname);
    assert.equal(comments.data.comments[0]?.automated, true);
    assert.ok(!("account_id" in comments.data.comments[0]));
    assert.ok(!("automatedMembers" in comments.data.comments[0]));
    const admin = await callFixture(env, "admin/member-search?q=" + encodeURIComponent(newAuthor.nickname), null, "a");
    assert.equal(admin.data.automatedMembers[0]?.comment_count, 1);
    assert.equal(admin.data.automatedMembers[0]?.comment_post_id, second.id);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM members").get().n, 2);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM comments WHERE post_id=1").get().n, 1);
  } finally {
    Math.random = originalRandom;
    sql.close();
  }
});

test("editorial drafts vary by style and do not repeat recent titles or bodies", async()=>{
 const {boardStyleNames,draftBoardPost,draftBoardComment}=await import("../functions/api/community/_board-drafts.mjs");
 assert.equal(new Set(boardStyleNames).size,20);
 const titles=[],bodies=[],styles=new Set();
 for(let i=0;i<120;i++){
  const category=["free","tips","pack"][i%3],p=draftBoardPost(category,titles,bodies);
  assert.ok(p?.title&&p?.body);assert.ok(!titles.includes(p.title));assert.ok(!bodies.includes(p.body));
  titles.push(p.title);bodies.push(p.body);styles.add(p.style);
  const c=draftBoardComment(category,p.title,[],p.body);
  assert.ok(c);const second=draftBoardComment(category,p.title,[c],p.body);assert.ok(second&&second!==c);
 }
 assert.ok(styles.size>=10);
 assert.equal(draftBoardPost("review",[]),null);
});

test("automation and action-only events do not inflate board views or visitor counts",async()=>{
 const {sql,env}=fixture(),{onRequest}=await load();
 const b={token:"a".repeat(32),page:"board",source:"direct",device:"desktop",kind:1};
 const hit=async(route,body,headers={})=>{
  const r=await onRequest({request:new Request(origin+"/api/community/"+route,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json","User-Agent":"Mozilla/5.0","CF-Connecting-IP":"192.0.2.1",...headers},body:JSON.stringify(body)}),env});
  assert.equal(r.status,200);return r.json();
 };
 try{
  for(const ua of ["ChatGPT-User","Claude-User","Perplexity-User","python-requests/2.32","GitHub-Actions"]){await hit("traffic",b,{"User-Agent":ua});assert.equal((await hit("view",{post_id:1},{"User-Agent":ua})).counted,false)}
  await hit("traffic",b,{"X-FG-Automation":"1"});
  assert.equal((await hit("view",{post_id:1},{"X-FG-Automation":"1"})).counted,false);
  await hit("traffic",{...b,kind:0});
  let r=await callFixture(env,"admin/traffic?range=1",null,"a");
  assert.equal(r.data.days.at(-1).visitors,0);assert.equal(r.data.days.at(-1).views,0);
  assert.equal(sql.prepare("SELECT views FROM posts WHERE id=1").get().views,0);
  await hit("traffic",b);
  r=await callFixture(env,"admin/traffic?range=1",null,"a");
  assert.equal(r.data.days.at(-1).visitors,1);assert.equal(r.data.days.at(-1).views,1);
 }finally{sql.close()}
});

test("independent editorial content includes occasional clearly labeled feature tips without repeated sentence templates",async()=>{
 const {draftBoardPost}=await import("../functions/api/community/_board-drafts.mjs");
 const titles=[],bodies=[];
 for(let i=0;i<40;i++){const p=draftBoardPost("free",titles,bodies);assert.ok(p);titles.push(p.title);bodies.push(p.body)}
 assert.ok(bodies.some(b=>b.includes("피파고수 전적진단")));
 assert.ok(bodies.some(b=>b.includes("피파고수 시세 그래프")));
 assert.equal(draftBoardPost("free",titles,bodies),null);
});

test("editorial revision preserves member posts, interacted posts, views and original text",async()=>{
 const {sql,env}=fixture();
 try{
  await callFixture(env,"posts");
  const {reviseEditorialPosts}=await import("../functions/api/community/_board-autopost.mjs");
  const time=Math.floor(Date.parse("2026-12-16T00:00:00Z")/1000);
  const add=(id,title,withComment=false)=>{
   const p=sql.prepare("INSERT INTO posts(category,prefix,title,body,created,views) VALUES('free','normal',?,'기존 자동 본문',?,7)").run(title,time);
   const postId=Number(p.lastInsertRowid);
   sql.prepare("INSERT INTO automated_board_accounts(id,nickname,slot,created,post_id) VALUES(?,?,?,?,?)").run("edit-"+id,"작성"+id,time+id,time,postId);
   if(withComment)sql.prepare("INSERT INTO comments(post_id,author,body,created) VALUES(?,'b','회원 댓글',?)").run(postId,time);
   return postId;
  };
  const eligible=add(1,"전적진단 이거부터 보자"),protectedPost=add(2,"시세 그래프 체크할 부분",true);
  const original=sql.prepare("SELECT * FROM posts WHERE id=?").get(eligible);
  const result=await reviseEditorialPosts(env.COMMUNITY_DB);
  assert.equal(result.revised,1);
  const revised=sql.prepare("SELECT * FROM posts WHERE id=?").get(eligible);
  assert.notEqual(revised.title,original.title);
  assert.notEqual(revised.body,original.body);
  assert.equal(revised.views,7);assert.equal(revised.created,time);
  assert.equal(sql.prepare("SELECT old_body FROM automated_board_revisions WHERE post_id=?").get(eligible).old_body,original.body);
  assert.equal(sql.prepare("SELECT title FROM posts WHERE id=?").get(protectedPost).title,"시세 그래프 체크할 부분");
  assert.equal(sql.prepare("SELECT title FROM posts WHERE id=1").get().title,"old post");
  assert.equal((await reviseEditorialPosts(env.COMMUNITY_DB)).revised,0);
 }finally{sql.close()}
});
