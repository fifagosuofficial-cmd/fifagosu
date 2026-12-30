const ORIGIN = "https://fifagosu.com";
const CALLBACK = ORIGIN + "/api/community/admin/kakao/callback";
const DAY = 86400, KST = 32400;
const bytes = new TextEncoder();
const sections = ["daily", "members", "feedback", "errors"];
const menus = {home:"홈",diag:"진단",market:"시세",trade:"거래",squad:"스쿼드",cards:"선수 카드",sim:"시뮬",news:"뉴스",board:"게시판",fun:"놀이터",guide:"가이드"};
const sources = {direct:"직접",fmkorea:"FM코리아",inven:"인벤",naver:"네이버",google:"구글",dcinside:"디시",youtube:"유튜브",daum:"다음",instagram:"인스타",other:"기타"};

export class KakaoError extends Error {
  constructor(message, status = 502, reason = "service") {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

export const kakaoConfigured = env => Boolean(env.KAKAO_REST_KEY && env.KAKAO_CLIENT_SECRET && /^[a-f0-9]{64}$/.test(env.KAKAO_TOKEN_KEY || ""));

export async function openKakao(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS kakao_ops (id INTEGER PRIMARY KEY CHECK(id=1), token TEXT, settings TEXT NOT NULL DEFAULT '{}', sent INTEGER, lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0)").run();
  await db.prepare("INSERT OR IGNORE INTO kakao_ops(id) VALUES(1)").run();
}

const row = db => db.prepare("SELECT * FROM kakao_ops WHERE id=1").first();
export async function kakaoStatus(db, env) {
  const state = await row(db);
  return {configured:kakaoConfigured(env), connected:!!state.token, settings:JSON.parse(state.settings), lastDay:state.sent == null ? null : date(state.sent)};
}

export async function saveKakaoSettings(db, input) {
  if (!sections.every(key => typeof input?.[key] === "boolean")) throw new KakaoError("알림 항목을 확인해 주세요.", 400);
  await db.prepare("UPDATE kakao_ops SET settings=? WHERE id=1").bind(JSON.stringify(Object.fromEntries(sections.map(key => [key,input[key]])))).run();
}

async function locked(db, action) {
  const lease = crypto.randomUUID();
  const time = Math.floor(Date.now()/1000);
  let acquired;
  try {
    acquired = await db.prepare("UPDATE kakao_ops SET lease=?,lease_until=? WHERE id=1 AND lease_until<=? RETURNING id").bind(lease,time+90,time).first();
  } catch {
    throw new KakaoError("D1 카카오 발송 잠금을 확인할 수 없습니다.",503,"lease");
  }
  if (!acquired) throw new KakaoError("다른 카카오 요청이 진행 중입니다. 잠시 후 다시 시도해 주세요.",409,"busy");
  try {
    return await action(await row(db));
  } finally {
    try {
      await db.prepare("UPDATE kakao_ops SET lease=NULL,lease_until=0 WHERE id=1 AND lease=?").bind(lease).run();
    } catch {
      console.warn("Kakao D1 lease release failed");
    }
  }
}

function requireConfig(env) {
  if (!kakaoConfigured(env)) throw new KakaoError("Cloudflare의 카카오 연동 설정을 확인해 주세요.",503);
}

export function kakaoConsent(env, state) {
  requireConfig(env);
  return "https://kauth.kakao.com/oauth/authorize?" + new URLSearchParams({response_type:"code",client_id:env.KAKAO_REST_KEY,redirect_uri:CALLBACK,scope:"talk_message",state});
}

async function tokenRequest(env, params) {
  let response;
  try {
    response = await fetch("https://kauth.kakao.com/oauth/token", {
      method:"POST", redirect:"manual", signal:AbortSignal.timeout(10000),
      headers:{"Content-Type":"application/x-www-form-urlencoded;charset=utf-8"},
      body:new URLSearchParams({...params,client_id:env.KAKAO_REST_KEY,client_secret:env.KAKAO_CLIENT_SECRET}).toString()
    });
  } catch {
    throw new KakaoError("카카오 토큰 서버에 연결할 수 없습니다.",502,"network");
  }
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    const code = /^KOE[0-9]{3}$/.test(failure?.error_code || "") ? failure.error_code : "token";
    throw new KakaoError("카카오 토큰 발급에 실패했습니다 (" + code + ").",502,code);
  }
  const data = await response.json().catch(() => null);
  if (typeof data?.access_token !== "string" || !data.access_token) throw new KakaoError("카카오 토큰 응답이 올바르지 않습니다.",502,"response");
  return data;
}

function tokenKey(env) {
  return crypto.subtle.importKey("raw",Uint8Array.from(env.KAKAO_TOKEN_KEY.match(/../g),hex=>parseInt(hex,16)),{name:"AES-GCM"},false,["encrypt","decrypt"]);
}

async function storeToken(db, env, token) {
  if (typeof token !== "string" || !token) throw new KakaoError("카카오 갱신 토큰을 발급받지 못했습니다.",502,"response");
  let sealed;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},await tokenKey(env),bytes.encode(token)));
    sealed = btoa(String.fromCharCode(...iv,...encrypted));
  } catch {
    throw new KakaoError("카카오 토큰을 암호화하지 못했습니다.",503,"encryption");
  }
  try {
    await db.prepare("UPDATE kakao_ops SET token=? WHERE id=1").bind(sealed).run();
  } catch {
    throw new KakaoError("D1에 카카오 토큰을 저장하지 못했습니다.",503,"storage");
  }
}

export async function connectKakao(db, env, code) {
  requireConfig(env);
  await locked(db, async () => {
    const data = await tokenRequest(env,{grant_type:"authorization_code",redirect_uri:CALLBACK,code});
    if (typeof data.scope !== "string" || !data.scope.split(/\s+/).includes("talk_message")) {
      throw new KakaoError("카카오톡 메시지 전송에 동의해 주세요.",403,"permission");
    }
    await storeToken(db,env,data.refresh_token);
  });
}

// 갱신 토큰은 두 달짜리예요. 쓸 때마다 확인하고, 카카오가 새 토큰을 주면(만료 한 달 전부터) 바로 바꿔 저장해요.
async function accessToken(db, env, sealed) {
  const packed = Uint8Array.from(atob(sealed),c=>c.charCodeAt(0));
  const refresh_token = new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:packed.slice(0,12)},await tokenKey(env),packed.slice(12)));
  const token = await tokenRequest(env,{grant_type:"refresh_token",refresh_token});
  if (token.refresh_token) await storeToken(db,env,token.refresh_token);
  return token.access_token;
}

async function sendText(access, text) {
  const link = ORIGIN + "/admin/";
  let response;
  try {
    response = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
      method:"POST", redirect:"manual", signal:AbortSignal.timeout(10000),
      headers:{Authorization:"Bearer "+access},
      body:new URLSearchParams({template_object:JSON.stringify({object_type:"text",text,link:{web_url:link,mobile_web_url:link},button_title:"관리자 열기"})})
    });
  } catch {
    throw new KakaoError("카카오 발송 결과를 확인할 수 없습니다.");
  }
  if (!response.ok || (await response.json()).result_code !== 0) throw new KakaoError("카카오가 메시지 발송을 승인하지 않았습니다.");
}

const reportDate = day => new Date(day*DAY*1000);
const date = day => reportDate(day).toISOString().slice(0,10);
const weekday = ["일","월","화","수","목","금","토"];
function koreanDate(day) {
  const value = reportDate(day);
  return value.getUTCFullYear()+"년 "+(value.getUTCMonth()+1)+"월 "+value.getUTCDate()+"일("+weekday[value.getUTCDay()]+")";
}
const fmt = n => new Intl.NumberFormat("ko-KR").format(n);
const diff = (current, previous, compact) => {
  const change = current - previous;
  if (!change) return "—";
  const arrow = change > 0 ? "▲" : "▼";
  const percent = previous ? Math.abs(Math.round(change/previous*100)) : null;
  return arrow + fmt(Math.abs(change)) + (!compact && percent ? " (" + percent + "%)" : "");
};

const events = "(SELECT visitor,page,source,kind FROM traffic_events WHERE day=? UNION ALL SELECT visitor,page,source,type='page' AS kind FROM traffic_events_v2 WHERE day=?)";
async function report(db, day, settings, test, note) {
  const q = (sql,...args) => db.prepare(sql).bind(...args);
  const statements = [];
  if (settings.daily) {
    const total = "SELECT COUNT(DISTINCT visitor) AS visitors,COALESCE(SUM(kind),0) AS views FROM " + events;
    statements.push(q(total,day,day),q(total,day-1,day-1),
      q("SELECT source AS label,COUNT(*) AS n FROM traffic_events_v2 WHERE day=? AND entry=1 GROUP BY source ORDER BY n DESC,source LIMIT 2",day),
      q("SELECT page AS label,COUNT(*) AS n FROM "+events+" WHERE kind=1 GROUP BY page ORDER BY n DESC,page LIMIT 2",day,day));
  }
  const start = day*DAY-KST, end = start+DAY;
  const optional = [
    ["members","신규 회원","SELECT COUNT(*) AS n FROM members WHERE created>=? AND created<?",start,end],
    ["feedback","건의·오류 접수","SELECT COUNT(*) AS n FROM private_contact WHERE created>=? AND created<?",start,end],
    ["errors","서비스 오류","SELECT COALESCE(SUM(n),0) AS n FROM ops_counts WHERE hour>=? AND hour<? AND outcome='error'",start/3600,end/3600]
  ].filter(([key])=>settings[key]);
  statements.push(...optional.map(([, ,sql,...args])=>q(sql,...args)));
  let result;
  try {
    result = await db.batch(statements);
  } catch {
    throw new KakaoError("D1 운영 통계 조회에 실패했습니다.",503);
  }
  if (result.length !== statements.length || result.some(r=>!r.success || !Array.isArray(r.results))) throw new KakaoError("D1 운영 통계 조회에 실패했습니다.",503);
  const traffic = settings.daily ? result.splice(0,4).map(x=>x.results) : null;
  const counts = optional.map(([,label],i)=>label+" "+fmt(result[i].results[0].n)+"건");
  const title = (test ? "[테스트] " : "📊 ") + "피파고수 일일 보고\n" + koreanDate(day);
  function format(compact) {
    const parts = [title];
    if (traffic) {
      const [[current],[previous],entries,pages] = traffic;
      const rank = (rows, labels) => rows.slice(0,compact?1:2)
        .map(x=>(labels[x.label] || "기타")+" "+fmt(x.n)).join(" · ") || "기록 없음";
      parts.push("고유 방문자 "+fmt(current.visitors)+"명",
        "조회수(PV) "+fmt(current.views)+"회",
        "",
        "전전일 대비",
        "방문 "+diff(current.visitors,previous.visitors,compact)+" · 조회 "+diff(current.views,previous.views,compact),
        "",
        "유입 "+rank(entries,sources),
        "인기 메뉴 "+rank(pages,menus));
    }
    if (counts.length) parts.push("",...(compact?[counts.join(" · ")]:counts));
    return parts.join("\n");
  }
  const drafts = [format(false),format(true)];
  if (note) drafts.unshift(...drafts.map(text => text+"\n\n"+note));
  return drafts.find(text => text.length <= 200) ?? drafts.at(-1);
}

// 시세 수집 실패 같은 고장 알림. 같은 key 는 한 번만 보내고, 하나라도 못 보내면 failed 로 알려서 깃허브 작업이 실패로 끝나게 해요.
export async function sendAlerts(db, env, issues) {
  if (!issues.length) return {status:"clear",issues:[]};
  const texts = issues.map(issue => issue.text);
  try {
    await openKakao(db);
    await db.prepare("CREATE TABLE IF NOT EXISTS ops_alerts (key TEXT PRIMARY KEY, sent INTEGER NOT NULL)").run();
    return await locked(db, async state => {
      const fresh = [];
      for (const issue of issues) {
        if (!await db.prepare("SELECT key FROM ops_alerts WHERE key=?").bind(issue.key).first()) fresh.push(issue);
      }
      if (!fresh.length) return {status:"already_sent",issues:texts};
      requireConfig(env);
      if (!state.token) throw new KakaoError("관리자 화면에서 카카오 계정을 연결해 주세요.",409);
      const access = await accessToken(db,env,state.token), now = Math.floor(Date.now()/1000);
      for (const issue of fresh) {
        await sendText(access,"⚠️ 피파고수 알림\n"+issue.text);
        await db.prepare("INSERT OR REPLACE INTO ops_alerts(key,sent) VALUES(?,?)").bind(issue.key,now).run();
      }
      await db.prepare("DELETE FROM ops_alerts WHERE sent<?").bind(now-90*DAY).run();
      return {status:"sent",sent:fresh.length,issues:texts};
    });
  } catch (error) {
    return {status:"failed",message:error instanceof KakaoError ? error.message : "알림을 보내지 못했습니다.",issues:texts};
  }
}

export async function deliverKakao(db, env, test = false, note = "") {
  await openKakao(db);
  return locked(db, async state => {
    const settings = JSON.parse(state.settings);
    if (!test && !sections.some(key=>settings[key])) {
      // 매일 보고를 꺼 두어도 고장 알림은 보내야 하니 토큰이 만료되지 않게 갱신만 해요.
      if (state.token && kakaoConfigured(env)) await accessToken(db,env,state.token);
      return {status:"disabled"};
    }
    requireConfig(env);
    if (!state.token) throw new KakaoError("관리자 화면에서 카카오 계정을 연결해 주세요.",409);
    const day = Math.floor((Date.now()/1000+KST)/DAY)-1;
    if (!test && state.sent >= day) return {status:"already_sent",day:date(day)};
    const message = await report(db,day,test ? {...settings,daily:true} : settings,test,note);
    if (message.length > 200) throw new KakaoError("카카오 메시지 길이를 초과했습니다.");
    await sendText(await accessToken(db,env,state.token),message);
    if (!test) await db.prepare("UPDATE kakao_ops SET sent=? WHERE id=1").bind(day).run();
    return {status:"sent",...(test ? {} : {day:date(day)})};
  });
}
