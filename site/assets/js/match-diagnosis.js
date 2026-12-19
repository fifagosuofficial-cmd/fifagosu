/* Deterministic match diagnosis. Browser and Node use the same rules. */
const FGMatchDiagnosis = (() => {
  const version = 2;
  const valid = (x, max) => Number.isFinite(x) && x >= 0 && x <= max;
  const count = (x, max = 500) => Number.isInteger(x) && valid(x, max) ? [x, 1] : null;
  const ratio = (a, b, max = 500) => Number.isInteger(a) && Number.isInteger(b) && b > 0 && valid(b, max) && valid(a, b) ? [a, b] : null;
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
  const percent = x => Math.round(x * 100) + '%';
  const fmt = (x, rate) => rate ? percent(x) : x.toFixed(2);
  const result = x => x?.matchDetail?.matchResult;
  const isResult = r => ['승', '무', '패'].includes(r);
  const opposite = r => ({승:'패', 패:'승', 무:'무'})[r];
  const attempt = (o, key) => count(o[key]);
  const conversion = (o, made, tried) => ratio(o[made], o[tried]);
  const rateFields = [
    ['pass','전체 패스','passSuccess','passTry',.06,100,'패스','짧은 패스 위주로 연결하고 공을 받기 전에 다음 패스 길을 확인해 보세요.','패스를 받는 선수 주변의 지원과 빌드업 방식을 점검해 보세요.'],
    ['short','짧은 패스','shortPassSuccess','shortPassTry',.07,75,'패스','가까운 선수의 몸 방향과 패스 길을 보고 연결해 보세요.','짧은 패스를 받을 때 주변에 지원할 선수가 충분한지 확인해 보세요.'],
    ['long','롱패스','longPassSuccess','longPassTry',.12,35,'롱패스','먼 거리로 보내기 전에 받는 선수 주변의 경합 상황을 확인해 보세요.','롱패스를 받을 선수의 위치와 주변 지원을 확인해 보세요.'],
    ['through','스루패스','throughPassSuccess','throughPassTry',.10,40,'침투 패스','침투 선수가 수비수와 나란해지는 순간에 패스를 연결해 보세요.','침투하는 선수와 패스를 넣는 선수의 배치와 역할을 함께 살펴보세요.'],
    ['driven','드리븐 땅볼패스','drivenGroundPassSuccess','drivenGroundPassTry',.12,30,'패스','가까운 선수에게 강한 패스를 주기 전에 받을 각도를 확인해 보세요.','빠른 땅볼 패스를 받는 위치에 지원 선수가 있는지 살펴보세요.'],
    ['lob','로빙 스루패스','lobbedThroughPassSuccess','lobbedThroughPassTry',.14,30,'침투 패스','수비 라인 뒤에 받을 공간이 열릴 때 로빙 패스를 써 보세요.','뒷공간을 노리는 선수와 패스 공급 위치를 확인해 보세요.'],
    ['bouncing','바운싱 로빙패스','bouncingLobPassSuccess','bouncingLobPassTry',.14,30,'공중 공격','낙하지점에서 먼저 받을 공간이 있는지 확인해 보세요.','롱볼 낙하지점 주변의 선수 배치와 지원을 점검해 보세요.']
  ];
  const playerFields = [
    ['dribble','드리블','dribbleSuccess','dribbleTry',.10,45,'드리블','수비가 붙으면 드리블을 이어가기보다 가까운 선수에게 연결해 보세요.','드리블이 잦은 위치와 패스를 받을 지원 선수를 확인해 보세요.'],
    ['duel','볼 경합','ballPossesionSuccess','ballPossesionTry',.09,50,'볼 경합','경합에 들어가기 전에 몸 방향을 잡고 가까운 패스 길을 확보해 보세요.','경합이 잦은 중원 위치의 지원 간격과 선수 구성을 확인해 보세요.'],
    ['aerial','공중볼 경합','aerialSuccess','aerialTry',.08,35,'공중볼','공이 올라올 때 낙하지점을 먼저 잡고 상대와의 위치를 확인해 보세요.','공중볼 경합을 맡는 선수의 키·점프와 주변 커버를 살펴보세요.']
  ];
  const coach = {
    attack:['박스 안으로 들어가는 패스와 슈팅 기회를 먼저 살펴보세요.','공격수의 위치와 박스 안 지원 인원을 먼저 살펴보세요.'],
    finish:['골문 앞에서 슈팅 각도와 상대 수비의 압박 여부를 확인해 보세요.','공격수의 결정력과 실제 슈팅 위치를 함께 살펴보세요.'],
    defence:['실점 전에 공간을 내준 위치를 보고 수비 간격부터 조정해 보세요.','실점 장면에서 수비 라인과 미드필더의 간격부터 점검해 보세요.'],
    tackle:['상대와 거리를 유지하다가 공이 발에서 떨어질 때 태클해 보세요.','태클이 잦은 위치와 수비 라인의 간격을 먼저 살펴보세요.'],
    timing:['이 시간대 장면을 다시 보고 수비 간격과 교체 시점을 점검해 보세요.','이 구간의 실점 장면과 교체 구성, 수비 간격을 확인해 보세요.'],
    lead:['리드한 뒤에는 무리한 전진 패스를 줄이고 수비 간격을 유지해 보세요.','득점 이후 역전을 허용한 경기의 수비 간격과 교체 구성을 살펴보세요.'],
    form:['해당 상대와 경기에서 반복해서 내준 공간을 확인해 보세요.','이 상대 포메이션에서 중앙과 측면 중 어느 쪽 공간을 내줬는지 점검해 보세요.'],
    lineup:['해당 카드의 역할과 주변 선수 지원을 먼저 살펴보세요.','해당 라인의 역할과 주변 선수의 지원 간격을 먼저 확인해 보세요.']
  };
  const metric = (id, label, group, gap, tries, read, direction = 1, fix = coach[group]) =>
    ({id,label,group,gap,tries,read,direction,fix,rate:tries>0});
  const per = (id, label, group, gap, read, direction = 1, fix) =>
    metric(id,label,group,gap,0,read,direction,fix);
  function playerPair(players, made, tried) {
    if (!players.length) return null;
    const values = players.map(({status:s = {}}) => {
      if (s[tried] === 0 && s[made] === 0) return [0,0];
      return ratio(s[made], s[tried], 200);
    });
    if (values.some(x => !x)) return null;
    const den = values.reduce((n,x) => n+x[1],0);
    return den ? [values.reduce((n,x) => n+x[0],0),den] : null;
  }
  function attemptPlayers(players, key) {
    if (!players.length || players.some(x => !count(x.status?.[key], 200))) return null;
    return count(players.reduce((n,x) => n+x.status[key],0));
  }
  const shot = (x, k) => count(x.shoot[k], 60);
  const shotRate = (x, a, b) => ratio(x.shoot[a], x.shoot[b], 60);
  const passShare = (key,x) => conversion(x.pass,key,'passTry');
  const role = pos => {
    if(pos==='GK')return 'keeper';
    if(['SW','RWB','RB','RCB','CB','LCB','LB','LWB'].includes(pos))return 'defenders';
    if(['RDM','CDM','LDM','RM','RCM','CM','LCM','LM','RAM','CAM','LAM'].includes(pos))return 'midfield';
    if(['RF','CF','LF','RW','RS','ST','LS','LW'].includes(pos))return 'forwards';
    return null;
  };
  const lineRating=(x,line)=>{
    const ratings=x.player.filter(p=>role(p.pos)===line).map(p=>p.status.spRating);
    return ratings.length>=(line==='keeper'?1:2)&&ratings.every(v=>valid(v,10))?[mean(ratings),1]:null;
  };
  const defs = [
    per('keeperRating','골키퍼 평균 평점','keeper',.35,x=>lineRating(x,'keeper'),1,coach.lineup),
    per('defenderRating','수비 라인 평균 평점','defenders',.32,x=>lineRating(x,'defenders'),1,coach.lineup),
    per('midfieldRating','중원 평균 평점','midfield',.32,x=>lineRating(x,'midfield'),1,coach.lineup),
    per('forwardRating','공격 라인 평균 평점','forwards',.38,x=>lineRating(x,'forwards'),1,coach.lineup),

    per('goals','경기당 득점','attack',.40,x=>shot(x,'goalTotal')),
    per('shots','경기당 슈팅','attack',1.6,x=>shot(x,'shootTotal')),
    per('onShots','경기당 유효슈팅','attack',1.15,x=>shot(x,'effectiveShootTotal')),
    per('insideShots','경기당 박스 안 슈팅','attack',1.15,x=>shot(x,'shootInPenalty')),
    per('corners','경기당 코너킥','attack',.75,x=>count(x.detail.cornerKick,30),1,['상대 수비를 맞혀 코너킥이 나온 장면보다, 박스 안으로 진입한 공격 전개를 살펴보세요.','박스 근처로 전개되는 공격 패턴과 지원 위치를 점검해 보세요.']),
    metric('accuracy','유효슈팅 비율','finish',.09,50,x=>shotRate(x,'effectiveShootTotal','shootTotal')),
    metric('finish','슈팅 득점률','finish',.06,50,x=>shotRate(x,'goalTotal','shootTotal')),
    metric('onFinish','유효슈팅 골 전환율','finish',.08,35,x=>shotRate(x,'goalTotal','effectiveShootTotal')),
    metric('outsideFinish','박스 밖 득점률','finish',.06,30,x=>shotRate(x,'goalOutPenalty','shootOutPenalty')),
    metric('insideFinish','박스 안 득점률','finish',.09,35,x=>shotRate(x,'goalInPenalty','shootInPenalty')),
    metric('headerFinish','헤딩 슈팅 득점률','finish',.12,25,x=>ratio(x.shoot.goalHeading,x.shoot.shootHeading,60)),
    metric('freekickFinish','프리킥 슈팅 득점률','finish',.15,20,x=>ratio(x.shoot.goalFreekick,x.shoot.shootFreekick,60)),
    metric('penaltyFinish','페널티킥 득점률','finish',.16,15,x=>ratio(x.shoot.goalPenaltyKick,x.shoot.shootPenaltyKick,30)),
    metric('outside','박스 밖 슈팅 비중','shotMix',.12,55,x=>shotRate(x,'shootOutPenalty','shootTotal'),0),
    metric('header','헤딩 슈팅 비중','shotMix',.12,40,x=>shotRate(x,'shootHeading','shootTotal'),0),
    metric('freekick','프리킥 슈팅 비중','shotMix',.07,40,x=>shotRate(x,'shootFreekick','shootTotal'),0),
    per('possession','평균 점유율','possession',6,x=>x.possession ? count(x.detail.possession,100) : null,0),
    per('passes','경기당 패스 시도','passVolume',12,x=>attempt(x.pass,'passTry'),0),
    per('shortVolume','경기당 짧은 패스 시도','passVolume',9,x=>attempt(x.pass,'shortPassTry'),0),
    per('throughVolume','경기당 스루패스 시도','throughVolume',2.5,x=>attempt(x.pass,'throughPassTry'),0),
    per('longVolume','경기당 롱패스 시도','longVolume',3,x=>attempt(x.pass,'longPassTry'),0),
    per('lobVolume','경기당 로빙 스루패스 시도','throughVolume',2,x=>attempt(x.pass,'lobbedThroughPassTry'),0),
    metric('shortShare','짧은 패스 비중','passMix',.12,100,x=>passShare('shortPassTry',x),0),
    metric('longShare','롱패스 비중','passMix',.065,100,x=>passShare('longPassTry',x),0),
    metric('throughShare','스루패스 비중','passMix',.06,100,x=>passShare('throughPassTry',x),0),
    metric('lobShare','로빙 스루패스 비중','passMix',.055,100,x=>passShare('lobbedThroughPassTry',x),0),
    metric('drivenShare','드리븐 땅볼패스 비중','passMix',.06,100,x=>passShare('drivenGroundPassTry',x),0),
    ...rateFields.map(([id,label,ok,total,gap,tries,group,...fix])=>metric(id,label+' 성공률',group,gap,tries,x=>conversion(x.pass,ok,total),1,fix)),
    ...playerFields.map(([id,label,ok,total,gap,tries,group,...fix])=>metric(id,label+' 성공률',group,gap,tries,x=>playerPair(x.player,ok,total),1,fix)),
    per('dribbles','경기당 드리블 시도','dribbles',5,x=>attemptPlayers(x.player,'dribbleTry'),0),
    per('duels','경기당 볼 경합 시도','duels',4,x=>attemptPlayers(x.player,'ballPossesionTry'),0),
    per('aerials','경기당 공중볼 경합 시도','aerials',3,x=>attemptPlayers(x.player,'aerialTry'),0),
    per('tackles','경기당 태클 시도','tackleVolume',3,x=>attempt(x.defence,'tackleTry'),0),
    metric('tackle','태클 성공률','tackle',.09,45,x=>conversion(x.defence,'tackleSuccess','tackleTry')),
    per('blocks','경기당 슈팅 블락','blockVolume',1.25,x=>attempt(x.defence,'blockSuccess'),0),
    metric('block','슈팅 블락 성공률','defence',.10,40,x=>conversion(x.defence,'blockSuccess','blockTry')),
    per('intercepts','경기당 가로채기','interceptVolume',2,x=>attemptPlayers(x.player,'intercept'),0),
    per('fouls','경기당 반칙','discipline',.8,x=>count(x.detail.foul,20),-1,['수비수가 뒤에서 들어가는 장면과 반칙이 나온 위치를 점검해 보세요.','반칙이 반복되는 수비 위치와 압박 간격을 점검해 보세요.']),
    per('yellows','경기당 경고','discipline',.45,x=>count(x.detail.yellowCards,11),-1,['이미 경고를 받은 선수로 무리하게 압박하는 장면을 줄여 보세요.','경고가 몰리는 선수와 위치, 교체 구성을 확인해 보세요.']),
    per('offsides','경기당 오프사이드','offsides',.85,x=>count(x.detail.offsideCount ?? x.detail.OffsideCount,20),-1,['침투하는 선수가 수비 라인을 넘기 전에 패스해 보세요.','침투 선수의 역할과 스루패스 공급 위치를 함께 확인해 보세요.']),
    per('against','경기당 실점','defence',.40,(x,o)=>shot(o,'goalTotal'),-1),
    per('allowedShots','경기당 허용 슈팅','defence',1.6,(x,o)=>shot(o,'shootTotal'),-1),
    per('allowedOn','경기당 허용 유효슈팅','defence',1.15,(x,o)=>shot(o,'effectiveShootTotal'),-1),
    per('allowedInside','경기당 허용 박스 안 슈팅','defence',1.1,(x,o)=>shot(o,'shootInPenalty'),-1),
    metric('concedeShot','피슈팅 실점률','defence',.075,50,(x,o)=>shotRate(o,'goalTotal','shootTotal'),-1),
    metric('concedeOn','피유효슈팅 실점률','defence',.095,35,(x,o)=>shotRate(o,'goalTotal','effectiveShootTotal'),-1),
    metric('headerAgainst','헤딩 실점 비중','aerialDefence',.18,20,(x,o)=>shotRate(o,'goalHeading','goalTotal'),-1,coach.defence)
  ];
  const event = (id,label,group,gap,read,direction=1,fix=coach[group]) =>
    ({...metric(id,label,group,gap,0,(x,o,r,i)=>{const v=read(x,o,r,i);return v==null?null:[+v,1]},direction,fix),rate:true});
  defs.push(
    event('blank','무득점 경기 비율','attack',.18,x=>x.goal===null?null:x.goal===0,-1),
    event('scoring','2득점 이상 경기 비율','attack',.20,x=>x.goal===null?null:x.goal>=2),
    event('rout','3득점 이상 경기 비율','attack',.18,x=>x.goal===null?null:x.goal>=3),
    event('clean','무실점 경기 비율','defence',.18,(x,o)=>o.goal===null?null:o.goal===0),
    event('concede2','2실점 이상 경기 비율','defence',.20,(x,o)=>o.goal===null?null:o.goal>=2,-1),
    event('concede3','3실점 이상 경기 비율','defence',.18,(x,o)=>o.goal===null?null:o.goal>=3,-1),
    event('red','퇴장 경기 비율','discipline',.16,x=>count(x.detail.redCards,11)?x.detail.redCards>0:null,-1,['퇴장이 나온 위치에서 태클을 줄이고 수비 위치를 먼저 잡아 보세요.','퇴장이 나온 위치와 압박 설정을 확인해 보세요.']),
    event('first','선제 득점 경기 비율','timing',.18,(x,o,r,i)=>Number.isFinite(i.first)?i.first===r:null),
    event('close','1골 차 경기 승률','lead',.24,(x,o,r)=>x.goal!==null&&o.goal!==null&&Math.abs(x.goal-o.goal)===1?result(x.raw)==='승':null),
    event('leadWin','선제 득점 후 승률','lead',.22,(x,o,r,i)=>i.first===r?result(x.raw)==='승':null),
    event('leadLoss','선제 득점 후 패배율','lead',.22,(x,o,r,i)=>i.first===r?result(x.raw)==='패':null,-1),
    event('comeback','선제 실점 후 역전승률','comeback',.20,(x,o,r,i)=>i.first===1-r?result(x.raw)==='승':null,1,coach.lead),
    event('draw','무승부 경기 비율','draw',.20,x=>result(x.raw)==='무',0),
    event('wideWin','3골 차 이상 승리 비율','outcome',.18,(x,o)=>x.goal!==null&&o.goal!==null?x.goal-o.goal>=3:null,1,coach.attack),
    event('wideLoss','3골 차 이상 패배 비율','outcome',.18,(x,o)=>x.goal!==null&&o.goal!==null?o.goal-x.goal>=3:null,-1,coach.defence),
    event('lastWinner','75분 이후 결승골 승리 비율','timing',.17,(x,o,r,i)=>i.lastWinner===undefined?null:i.lastWinner===r)
  );
  const windows = ['0~15분','15~30분','30~45분','45~60분','60~75분','75분 이후'];
  windows.forEach((label,i)=>{
    defs.push(
      event('score'+i,label+' 득점 경기 비율','scoreTime',.19,x=>x.bins?x.bins[i]>0:null,1,coach.timing),
      event('allow'+i,label+' 실점 경기 비율','allowTime',.19,(x,o)=>o.bins?o.bins[i]>0:null,-1,coach.timing),
      metric('timeShare'+i,label+' 실점 비중','timeShare',.17,18,(x,o)=>o.bins?ratio(o.bins[i],o.goal,60):null,-1,coach.timing));
  });
  const byId = Object.fromEntries(defs.map(x=>[x.id,x]));
  const asymmetricIds = new Set(['leadWin','leadLoss','comeback','timeShare0','timeShare1','timeShare2','timeShare3','timeShare4','timeShare5']);
  function side(raw) {
    const shoot=raw.shoot||{}, goal=count(shoot.goalTotal,30)?.[0]??null;
    const detail=raw.matchDetail, shots=raw.shootDetail, goals=Array.isArray(shots)?shots.filter(x=>x?.result===3).map(x=>x.goalTime):null;
    const times=goal!==null&&goals?.length===goal&&goals.every(t=>valid(t,7200))?goals:null;
    const bins=times&&Array(6).fill(0);
    if (times) times.forEach(t=>bins[Math.min(5,Math.floor(t/900))]++);
    return {raw,shoot,detail,goal,times,bins,pass:raw.pass||{},defence:raw.defence||{},player:(Array.isArray(raw.player)?raw.player:[]).filter(p=>p?.status?.spRating>0)};
  }
  function normalize(matches,mode) {
    const seen=new Set(),rows=[];
    const sorted=[...(matches||[])].sort((a,b)=>(Date.parse(b?.matchDate)||0)-(Date.parse(a?.matchDate)||0)||String(a?.matchId??'').localeCompare(String(b?.matchId??'')));
    for (const m of sorted) {
      const id=m?.matchId, info=m?.matchInfo, a=info?.[0],b=info?.[1];
      if (!isResult(result(a))||!isResult(result(b))||opposite(result(a))!==result(b)||
          (m.matchType!=null&&+m.matchType!==+mode)||[a,b].some(x=>x.matchDetail.matchEndType!=null&&x.matchDetail.matchEndType!==0)||
          (id!=null&&seen.has(id))) continue;
      if(id!=null)seen.add(id);
      const me=side(a),opp=side(b),total=a.matchDetail.possession+b.matchDetail.possession;
      me.possession=opp.possession=valid(a.matchDetail.possession,100)&&valid(b.matchDetail.possession,100)&&total>=98&&total<=102;
      let first,lastWinner;
      if(me.times&&opp.times&&(me.goal===opp.goal?'무':me.goal>opp.goal?'승':'패')===result(a)){
        const f=Math.min(...me.times),o=Math.min(...opp.times);
        first=f===o?-1:Number(o<f);
        const events=[...me.times.map(t=>[t,0]),...opp.times.map(t=>[t,1])].sort((a,b)=>a[0]-b[0]);
        lastWinner=-1;
        const winner=result(a)==='승'?0:result(a)==='패'?1:-1;
        if(winner>=0&&!events.some(([t],i)=>i&&t===events[i-1][0])){
          let diff=0,last=null;
          for(const [t,r] of events){diff+=r===winner?1:-1;if(diff===1&&r===winner)last=t}
          if(last!==null&&last>=4500)lastWinner=winner;
        } else if(winner>=0&&events.length)lastWinner=undefined;
      } else {me.bins=opp.bins=null}
      rows.push({me,opp,result:result(a),first,lastWinner,date:Date.parse(m.matchDate)});
    }
    return rows;
  }
  function measure(def,rows) {
    const paired=[],mine=[],opp=[];
    for(const [i,row] of rows.entries()){
      const {me,opp:other}=row;
      const a=def.read(me,other,0,row), b=def.read(other,me,1,row);
      if(a)mine.push({value:a,i,row});
      if(b)opp.push({value:b,i,row});
      if(a&&b)paired.push({a,b,i,row});
    }
    const asymmetric=asymmetricIds.has(def.id);
    const A=asymmetric?mine:paired.map(x=>({value:x.a,i:x.i,row:x.row}));
    const B=asymmetric?opp:paired.map(x=>({value:x.b,i:x.i,row:x.row}));
    const sums=group=>group.reduce(([n,d],x)=>[n+x.value[0],d+x.value[1]],[0,0]);
    const [am,ad]=sums(A),[bm,bd]=sums(B);
    const min=['leadWin','leadLoss','comeback','close'].includes(def.id)?8:Math.max(10,Math.ceil(rows.length*(asymmetric?.22:.60)));
    if(A.length<min||B.length<min||ad<Math.max(1,def.tries)||bd<Math.max(1,def.tries))return null;
    const compare=(x,y)=>x[0]/x[1]-y[0]/y[1];
    const a=am/ad,b=bm/bd,delta=a-b;
    const sign=Math.sign(delta);
    const repeat=asymmetric?null:paired.filter(x=>compare(x.a,x.b)*sign>1e-9).length/paired.length;
    const recent=paired.filter(x=>x.i<Math.ceil(rows.length/2));
    const latest=recent.length>=5?mean(recent.map(x=>compare(x.a,x.b))):null;
    const wins=A.filter(x=>x.row.result==='승'),losses=A.filter(x=>x.row.result==='패');
    const [wn,wd]=sums(wins),[ln,ld]=sums(losses);
    const association=wins.length>=5&&losses.length>=5&&wd>0&&ld>0?{win:wn/wd,loss:ln/ld,wins:wins.length,losses:losses.length}:null;
    return {a,b,delta,repeat,latest,association,n:A.length,otherN:B.length,attempts:ad,otherAttempts:bd};
  }

  const own = (id, sign, cut, span) => [id,sign,cut,span,false];
  const gap = (id, sign, cut=1, span=1.5) => [id,sign,cut,span,true];
  const hi = (id, cut, span) => own(id,1,cut,span);
  const lo = (id, cut, span) => own(id,-1,cut,span);
  // ID and group are stable across report exports. Criteria use the exact sample shown in help.
  const styles = [
    ['tackle-spam','태클 남발형','tackle','tackle',[hi('tackles',16,8),gap('tackles',1,1.5),gap('tackle',-1,1.3)]],
    ['tackle-master','태클 장인형','tackle','tackle',[hi('tackle',.65,.25),gap('tackles',1),gap('tackle',1)]],
    ['tackle-selective','태클 타이밍형','tackle','tackle',[gap('tackles',-1),gap('tackle',1)]],
    ['tackle-shy','태클 고전형','tackle','tackle',[gap('tackles',-1),gap('tackle',-1)]],
    ['open-gate','자동문 수비형','defence','gate',[hi('against',3,1.5),hi('concede3',.50,.35),gap('allowedShots',1),gap('against',1)]],
    ['wall','철벽 수비형','defence','wall',[lo('against',.8,.6),hi('clean',.45,.35),gap('allowedShots',-1),gap('against',-1)]],
    ['body-block','육탄 방어형','defence','wall',[gap('blocks',1),gap('block',1)]],
    ['intercepts','패스 차단기형','defence','defweak',[gap('intercepts',1),gap('allowedOn',-1)]],
    ['pressure-faced','골키퍼 야근형','defence','keeper',[hi('allowedOn',6,4),gap('allowedOn',1),gap('concedeOn',-1)]],
    ['leaky-box','박스 안 출입 자유형','defence','gate',[hi('allowedInside',6,4),gap('allowedInside',1),gap('against',1)]],
    ['foul','반칙 수집가형','discipline','cards',[hi('fouls',3,3),gap('fouls',1),gap('yellows',1)]],
    ['red','퇴장 단골형','discipline','cards',[gap('red',1),hi('red',.18,.22)]],
    ['offside','오프사이드 단골형','discipline','off',[hi('offsides',2.5,2),gap('offsides',1)]],
    ['longshots','중거리 중독형','shots','longshot',[hi('outside',.60,.25),hi('shots',6,5)]],
    ['sniper','중거리 저격수형','shots','longshot',[hi('outside',.35,.23),hi('outsideFinish',.20,.2),gap('outsideFinish',1)]],
    ['bombard','슈팅 난사형','attack','bombard',[hi('shots',11,6),lo('finish',.15,.12),gap('shots',1),gap('finish',-1)]],
    ['accuracy-miss','골문 바깥 단골형','attack','off',[lo('accuracy',.40,.22),gap('shots',1),gap('accuracy',-1)]],
    ['finisher','골문 저격수형','attack','finish',[hi('accuracy',.70,.20),hi('onFinish',.45,.25),gap('accuracy',1),gap('onFinish',1)]],
    ['one-shot','한 방 승부사형','attack','assassin',[gap('shots',-1),gap('finish',1),hi('goals',1.3,1.4)]],
    ['headed','헤딩 집착형','shots','header',[hi('header',.40,.25),hi('shots',6,5)]],
    ['heading-scorer','헤딩 해결사형','shots','header',[hi('header',.20,.21),hi('headerFinish',.30,.25),gap('headerFinish',1)]],
    ['finishing-gap','골 결정력 실종형','attack','finish',[lo('onFinish',.20,.15),hi('onShots',4,4),gap('onShots',1),gap('onFinish',-1)]],
    ['goals','득점 폭격기형','attack','master',[hi('goals',3,2),hi('rout',.55,.35)]],
    ['goalless','무득점 단골형','attack','off',[hi('blank',.50,.35),gap('blank',1)]],
    ['box-scorer','박스 안 해결사형','shots','assassin',[hi('insideFinish',.35,.25),lo('outside',.27,.20),gap('insideFinish',1)]],
    ['box-chances','박스 안 기회 설계형','shots','bombard',[lo('outside',.25,.17),gap('insideShots',1)]],
    ['slow-possession','볼돌리기 장인형','possession','possess',[hi('possession',60,10),lo('shots',5,4),gap('shots',-1)]],
    ['possession','볼 소유권 등록형','possession','possess',[hi('possession',62,10)]],
    ['tiki','짧은 패스 연결형','possession','tiki',[hi('possession',54,10),hi('shortShare',.58,.20),gap('short',1)]],
    ['pass-lost','패스 미아형','pass','passfail',[lo('pass',.70,.16),gap('pass',-1)]],
    ['pass-master','패스 마에스트로형','pass','passfactory',[hi('pass',.90,.08),gap('passes',1),gap('pass',1)]],
    ['long-ball','뻥축구형','pass','longpass',[hi('longShare',.28,.18),hi('longVolume',12,10)]],
    ['long-ball-master','롱패스 배송형','pass','longpass',[hi('longShare',.16,.16),gap('long',1)]],
    ['through','침투 중독형','pass','through',[hi('throughShare',.25,.15),hi('throughVolume',15,12)]],
    ['through-master','침투 패스 설계자형','pass','through',[hi('throughShare',.13,.15),gap('through',1)]],
    ['lob','공중 침투패스형','pass','through',[hi('lobShare',.11,.14),gap('lobVolume',1)]],
    ['driven','강한 땅볼패스형','pass','tiki',[hi('drivenShare',.12,.15)]],
    ['dribble-spam','드리블 중독형','dribble','physical',[gap('dribbles',1,2),gap('dribble',-1,1.5)]],
    ['dribble-master','드리블 마술사형','dribble','physical',[gap('dribbles',1,1.5),gap('dribble',1,1.5)]],
    ['dribble-efficient','짧고 굵은 돌파형','dribble','physical',[gap('dribbles',-1),gap('dribble',1)]],
    ['duel-master','몸싸움 장인형','duel','physical',[hi('duel',.65,.20),gap('duel',1)]],
    ['duel-weak','종이 인형형','duel','physical',[lo('duel',.35,.22),gap('duel',-1)]],
    ['aerial-master','제공권 지배자형','aerial','header',[hi('aerial',.65,.20),gap('aerials',1),gap('aerial',1)]],
    ['aerial-weak','공중볼 열세형','aerial','header',[gap('aerial',-1),gap('headerAgainst',1)]],
    ['late','막판 실점 집중형','timing','late',[hi('timeShare5',.40,.30),hi('allow5',.40,.30),gap('allow5',1)]],
    ['slow-start','슬로우 스타터형','timing','first',[hi('timeShare0',.29,.29),gap('allow0',1)]],
    ['second-start','후반 시작 주의형','timing','late',[hi('timeShare3',.29,.29),gap('allow3',1)]],
    ['fast-start','초반 15분 득점형','timing','first',[gap('score0',1),hi('score0',.38,.30)]],
    ['late-winner','극장골 주인공형','timing','drama',[hi('lastWinner',.20,.28),gap('lastWinner',1)]],
    ['late-loser','극장골 피해자형','timing','late',[hi('timeShare5',.35,.30),gap('lastWinner',-1)]],
    ['second-wind','후반 기어 올리는 형','timing','drama',[gap('score5',1),gap('score0',-1)]],
    ['comeback','역전의 명수형','lead','comeback',[hi('comeback',.50,.35)]],
    ['lead-loss','선제골 후 역전패형','lead','donate',[hi('leadLoss',.50,.35)]],
    ['lead-hold','선제골 사수형','lead','hold',[hi('leadWin',.85,.15)]],
    ['close-win','접전 승부사형','lead','close',[hi('close',.80,.20)]],
    ['close-loss','접전 고전형','lead','close',[lo('close',.20,.20)]],
    ['both-score','골잔치형','shape','attack',[hi('rout',.45,.35),hi('concede2',.45,.35)]],
    ['draw','무승부 수집가형','shape','draw',[hi('draw',.45,.35)]],
    ['heavy-swings','롤러코스터형','shape','roller',[hi('wideWin',.20,.25),hi('wideLoss',.20,.25)]],
    ['attack-only','공격 몰빵형','shape','attack',[hi('shots',10,6),hi('against',2,2),gap('goals',1),gap('allowedOn',1)]],
    ['defence-only','수비 몰빵형','shape','bus',[lo('shots',5,4),lo('against',1.2,.8),gap('allowedOn',-1),gap('goals',-1)]],
    ['low-possession','저점유 효율형','possession','counter',[lo('possession',45,10),gap('finish',1),hi('goals',1.3,1.3)]],
    ['pinned-back','슈팅 밀리는 수세형','possession','keeper',[lo('possession',45,10),gap('shots',-1)]],
    ['clear-winning','다득점 순항형','shape','master',[hi('wideWin',.40,.35),hi('clean',.40,.35),hi('rout',.50,.35)]],
    ['driven-master','강한 땅볼패스 설계형','pass','tiki',[hi('drivenShare',.11,.15),gap('driven',1)]],
    ['header-shield','헤딩 수비 방패형','aerial','wall',[gap('aerial',1),gap('headerAgainst',-1)]],
    ['scoring-balance','공수 균형형','shape','hex',[gap('goals',1),gap('allowedOn',-1),gap('pass',1)]]
  ];
  function check(criterion, values, mode) {
    const [id, sign, cutoff, span, against]=criterion, v=values[id], def=byId[id];
    if(!v)return null;
    const cut=mode==='52'&&id==='goals'&&!against&&sign>0&&cutoff<3?cutoff-.15:cutoff;
    const value=(against?v.delta/def.gap:v.a)*sign;
    const boundary=against?cut:cut*sign;
    if(value<boundary-1e-9)return null;
    if(against&&v.repeat!=null&&v.repeat<.34)return null;
    if(against&&v.latest!=null&&v.latest*sign<-def.gap*.45)return null;
    return {id,score:Math.min(1,(value-boundary)/span),rule:def.label+' '+(against?'상대보다 '+(def.rate?Math.round(cut*def.gap*100)+'%p':(cut*def.gap).toFixed(2))+' 이상 '+(sign>0?'높음':'낮음'):fmt(cut,def.rate)+(sign>0?' 이상':' 이하'))};
  }
  function describe(id,v) {
    const d=byId[id],base=d.label+' '+fmt(v.a,d.rate);
    return base+' · 상대 '+fmt(v.b,d.rate)+' · 내 '+v.n+'경기'+(v.otherN===v.n?'':' / 상대 '+v.otherN+'경기');
  }
  function everydayStyle(values,rows,mode) {
    const n=rows.length, options=[];
    function add(id,name,art,weight,short,count=n){
      if(weight>=1)options.push({id,name,art,weight,short,n:count});
    }
    for(const [key,cut,id,name,art] of [
      ['throughShare',.15,'runner','뒷공간 탐색형','through'],
      ['longShare',.16,'switcher','롱패스 전개형','longpass'],
      ['shortShare',.60,'connector','짧은 패스 선호형','tiki'],
      ['outside',.38,'distance','중거리 도전형','longshot'],
      ['header',.20,'air-route','헤딩 도전형','header'],
      ['shots',8,'shooter','슈팅 적극형','bombard'],
      ['possession',53,'tempo','점유 전개형','possess'],
      ['pass',.84,'link','패스 연결형','passfactory']
    ]){
      const v=values[key];
      if(v)add(id,name,art,v.a/cut,byId[key].label+' '+fmt(v.a,byId[key].rate),v.n);
    }
    const games=rows.filter(r=>r.me.goal!==null&&r.opp.goal!==null);
    if(games.length){
      const share=(fn,cut,id,name,art,label)=>{
        const k=games.filter(r=>fn(r.me.goal,r.opp.goal)).length;
        add(id,name,art,k/games.length/cut,label+' '+k+'/'+games.length+'경기',games.length);
      };
      share((a,b)=>Math.abs(a-b)===1,.55,'tight','한 골 차 승부형','close','한 골 차');
      share((a,b)=>a>0&&b>0,.65,'exchange','골 주고받기형','attack','양 팀 득점');
      share((a,b)=>a+b<=2,.65,'compact','한 골이 소중한 형','wall','합계 2골 이하');
      share(a=>a>=2,.55,'double','멀티골 도전형','finish','2득점 이상');
      share((a,b)=>b===0,.35,'guard','무실점 지킴이형','keeper','무실점');
    }
    const w=rows.filter(r=>r.result==='승').length,d=rows.filter(r=>r.result==='무').length;
    const pick=options.sort((a,b)=>b.weight-a.weight)[0]||{
      id:'balanced',name:'자유 전술형',art:'balanced',short:w+'승 '+d+'무 '+(n-w-d)+'패',n};
    return {...pick,group:'everyday',secondary:[],evidence:pick.short,
      detail:pick.short+' · 유효 '+pick.n+'경기\n'+(mode==='52'?'감독모드':'공식경기')+
        (n<10?' · 최근 소수 경기 기준으로 붙인 별명입니다.':' · 최근 경기 기록으로 붙인 별명입니다.')};
  }
  function selectStyle(values,n,mode,sample,rows) {
    if(sample||!n)return {id:'pending',art:'pending',name:sample?'체험 감독형':'새내기 감독형',short:sample?'예시 경기':'아직 경기 기록이 없어요',detail:'실제 경기 기록이 생기면 성향을 분석해요.',secondary:[],n};
    if(n<10)return everydayStyle(values,rows,mode);
    const candidates=[];
    for(const [id,name,group,art,criteria] of styles) {
      const tests=criteria.map(c=>check(c,values,mode));
      if(tests.some(x=>!x))continue;
      const evidence=tests.map(t=>describe(t.id,values[t.id]));
      const coverage=Math.min(...tests.map(t=>values[t.id].n/n));
      const score=Math.round(55+mean(tests.map(t=>t.score))*24+Math.min(15,(tests.length-1)*7)+coverage*5);
      candidates.push({id,name,group,art,score,short:evidence[0].split(' · ')[0],n:Math.min(...tests.map(t=>values[t.id].n)),
        evidence:evidence.join(' / '),detail:evidence.join('\n')+'\n판정 기준 '+tests.map(t=>t.rule).join(' / ')});
    }
    candidates.sort((a,b)=>b.score-a.score||b.n-a.n||a.id.localeCompare(b.id));
    if(!candidates.length)return everydayStyle(values,rows,mode);
    const top=candidates[0];
    const groups=new Set([top.group]), secondary=[];
    for(const x of candidates.slice(1)){
      if(groups.has(x.group)||x.score<65)continue;
      groups.add(x.group);secondary.push(x);
      if(secondary.length===2)break;
    }
    const extra=secondary.length?'\n보조 유형\n'+secondary.map(x=>x.name+' · '+x.detail).join('\n'):'';
    return {...top,detail:top.detail+extra+'\n'+(mode==='52'?'감독모드 팀 성향':'공식경기 성향')+' · 실제 경기 기록 기반',secondary};
  }
  // Combined diagnoses use conditions with distinct observations and an actionable primary metric.
  const patterns = [
    ['possession-flat','weak','점유율 우세에도 슈팅 기회 부족','attack','shots',[hi('possession',54,10),gap('shots',-1)]],
    ['possession-blank','weak','볼을 오래 잡은 표본에서 득점 성과 부족','attack','blank',[hi('possession',54,10),gap('blank',1)]],
    ['passing-flat','weak','패스 정확도에 비해 공격 기회 부족','attack','insideShots',[gap('pass',1),gap('insideShots',-1)]],
    ['volume-accuracy','weak','슈팅 횟수 대비 유효슈팅 부족','finish','accuracy',[gap('shots',1),gap('accuracy',-1)]],
    ['volume-conversion','weak','많은 유효슈팅에도 골 전환 부진','finish','onFinish',[gap('onShots',1),gap('onFinish',-1)]],
    ['outside-inefficient','weak','박스 밖 슈팅 의존과 낮은 중거리 득점률','finish','outsideFinish',[hi('outside',.39,.20),gap('outsideFinish',-1)]],
    ['inside-inefficient','weak','박스 안 기회는 많지만 마무리 부족','finish','insideFinish',[gap('insideShots',1),gap('insideFinish',-1)]],
    ['header-inefficient','weak','헤딩 시도 비중에 비해 득점 효율 부족','finish','headerFinish',[hi('header',.24,.20),gap('headerFinish',-1)]],
    ['goal-defense-tradeoff','weak','득점 우세에도 실점 부담이 큼','defence','against',[gap('goals',1),gap('against',1)]],
    ['defense-attack-tradeoff','weak','실점은 적지만 득점 기회가 부족','attack','shots',[gap('against',-1),gap('shots',-1)]],
    ['open-box','weak','박스 안 슈팅 허용과 유효슈팅 실점률 열세','defence','concedeOn',[gap('allowedInside',1),gap('concedeOn',1)]],
    ['shot-allowed','weak','상대 슈팅이 자주 골문으로 향함','defence','allowedOn',[gap('allowedShots',1),gap('allowedOn',1)]],
    ['tackle-waste','weak','태클 시도에 비해 성공률 부족','tackle','tackle',[gap('tackles',1),gap('tackle',-1)]],
    ['tackle-fouls','weak','태클 효율 저하와 잦은 반칙이 함께 나타남','tackle','tackle',[gap('tackle',-1),gap('fouls',1)]],
    ['dribble-waste','weak','드리블 시도에 비해 성공률 부족','드리블','dribble',[gap('dribbles',1),gap('dribble',-1)]],
    ['duel-lost','weak','경합이 잦은데 공을 지키는 비율이 낮음','볼 경합','duel',[gap('duels',1),gap('duel',-1)]],
    ['aerial-head','weak','공중볼 경합 열세와 헤딩 실점이 겹침','aerialDefence','headerAgainst',[gap('aerial',-1),gap('headerAgainst',1)]],
    ['through-waste','weak','스루패스 시도 비중에 비해 연결이 부족','침투 패스','through',[hi('throughShare',.15,.18),gap('through',-1)]],
    ['long-waste','weak','롱패스 의존에 비해 연결이 부족','롱패스','long',[hi('longShare',.17,.19),gap('long',-1)]],
    ['lob-waste','weak','로빙 스루패스 비중에 비해 연결이 부족','침투 패스','lob',[hi('lobShare',.10,.16),gap('lob',-1)]],
    ['early-first','weak','초반 실점과 선제골 열세가 겹침','timing','allow0',[gap('allow0',1),gap('first',-1)]],
    ['lead-late','weak','선제골 이후 패배와 후반 실점 집중','lead','leadLoss',[hi('leadLoss',.35,.35),hi('timeShare5',.33,.30)]],
    ['close-late','weak','접전 승률 열세와 후반 실점 집중','lead','close',[lo('close',.38,.29),hi('timeShare5',.33,.30)]],
    ['close-blank','weak','한 골 차 승부에 약하고 무득점도 잦음','lead','close',[lo('close',.37,.28),gap('blank',1)]],
    ['driven-waste','weak','강한 땅볼패스 시도에 비해 연결이 부족','패스','driven',[hi('drivenShare',.11,.15),gap('driven',-1)]],
    ['short-waste','weak','짧은 패스 비중에 비해 정확도가 낮음','패스','short',[hi('shortShare',.60,.19),gap('short',-1)]],
    ['low-possession-efficient','strong','낮은 점유율에서도 효율적인 득점','finish','finish',[lo('possession',46,11),gap('finish',1),hi('goals',1.3,1.6)]],
    ['high-possession-efficient','strong','점유율 우세를 박스 안 기회로 연결','attack','insideShots',[hi('possession',55,9),gap('insideShots',1)]],
    ['finish-accurate','strong','슈팅 정확도와 골 전환율이 모두 우세','finish','onFinish',[gap('accuracy',1),gap('onFinish',1)]],
    ['shot-volume-good','strong','슈팅을 많이 만들면서 정확도도 유지','attack','shots',[gap('shots',1),gap('accuracy',1)]],
    ['inside-prod','strong','박스 안 슈팅 빈도와 득점률이 모두 우세','finish','insideFinish',[gap('insideShots',1),gap('insideFinish',1)]],
    ['outside-prod','strong','박스 밖 슈팅을 자주 시도하고 득점률도 높음','finish','outsideFinish',[hi('outside',.37,.24),gap('outsideFinish',1)]],
    ['header-prod','strong','헤딩 슈팅 활용과 득점 효율이 모두 높음','finish','headerFinish',[hi('header',.22,.21),gap('headerFinish',1)]],
    ['clean-compact','strong','박스 안 슈팅을 적게 허용하며 무실점 유지','defence','clean',[gap('allowedInside',-1),gap('clean',1)]],
    ['block-efficiency','strong','블락 횟수와 성공률이 모두 우세','defence','block',[gap('blocks',1),gap('block',1)]],
    ['intercept-suppress','strong','가로채기가 많고 상대 유효슈팅 허용이 적음','defence','allowedOn',[gap('intercepts',1),gap('allowedOn',-1)]],
    ['tackle-clean','strong','높은 태클 성공률과 낮은 반칙 빈도','tackle','tackle',[gap('tackle',1),gap('fouls',-1)]],
    ['tackle-heavy','strong','많은 태클을 높은 성공률로 처리','tackle','tackle',[gap('tackles',1),gap('tackle',1)]],
    ['dribble-good','strong','많은 드리블을 높은 성공률로 처리','드리블','dribble',[gap('dribbles',1),gap('dribble',1)]],
    ['duel-good','strong','반복되는 볼 경합에서 성공률 우세','볼 경합','duel',[gap('duels',1),gap('duel',1)]],
    ['duel-aerial','strong','볼 경합과 공중볼 경합에 고르게 강함','볼 경합','duel',[gap('duel',1),gap('aerial',1)]],
    ['aerial-denial','strong','공중볼 경합에 강하고 헤딩 실점 비중이 낮음','aerialDefence','aerial',[gap('aerial',1),gap('headerAgainst',-1)]],
    ['pass-volume-good','strong','패스 시도와 성공률이 모두 우세','패스','pass',[gap('passes',1),gap('pass',1)]],
    ['short-good','strong','짧은 패스 활용과 정확도가 모두 우세','패스','short',[hi('shortShare',.58,.20),gap('short',1)]],
    ['through-good','strong','스루패스 활용과 정확도가 모두 우세','침투 패스','through',[hi('throughShare',.14,.16),gap('through',1)]],
    ['long-good','strong','롱패스 활용과 정확도가 모두 우세','롱패스','long',[hi('longShare',.17,.18),gap('long',1)]],
    ['lob-good','strong','로빙 스루패스 활용과 정확도가 모두 우세','침투 패스','lob',[hi('lobShare',.10,.16),gap('lob',1)]],
    ['driven-good','strong','강한 땅볼패스 활용과 정확도가 모두 우세','패스','driven',[hi('drivenShare',.11,.15),gap('driven',1)]],
    ['lead-early','strong','초반 득점과 선제골 이후 승리 유지','lead','leadWin',[gap('score0',1),hi('leadWin',.78,.20)]],
    ['late-close-good','strong','막판 득점과 한 골 차 승부에 강함','lead','close',[gap('lastWinner',1),hi('close',.70,.25)]],
    ['comeback-late','strong','선제 실점 후 역전과 후반 득점에 강함','comeback','comeback',[hi('comeback',.35,.40),gap('score5',1)]],
    ['short-without-depth','weak','짧은 패스 비중이 높고 박스 안 기회가 적음','attack','insideShots',[hi('shortShare',.60,.20),gap('insideShots',-1)]],
    ['long-and-offside','weak','롱패스 비중과 오프사이드 빈도가 함께 높음','offsides','offsides',[hi('longShare',.18,.18),gap('offsides',1)]],
    ['through-and-offside','weak','스루패스 비중이 높고 오프사이드가 잦음','offsides','offsides',[hi('throughShare',.16,.17),gap('offsides',1)]],
    ['possession-no-accuracy','weak','높은 점유율에도 유효슈팅 정확도 부족','finish','accuracy',[hi('possession',55,10),gap('accuracy',-1)]],
    ['narrow-chances','weak','박스 밖 비중은 낮고 박스 안 시도도 적음','attack','insideShots',[lo('outside',.28,.20),gap('insideShots',-1)]],
    ['low-volume-good-accuracy','weak','슈팅 정확도는 높지만 기회 자체가 적음','attack','shots',[gap('shots',-1),gap('accuracy',1)]],
    ['few-shots-efficient','strong','슈팅은 적어도 한 번의 기회를 골로 연결','finish','finish',[gap('shots',-1),gap('finish',1)]],
    ['finish-stops-loss','weak','실점 기회는 적게 내줘도 허용 슈팅 실점률이 높음','defence','concedeShot',[gap('allowedShots',-1),gap('concedeShot',1)]],
    ['possession-protects','strong','점유율이 높으면서 상대 유효슈팅 허용이 적음','defence','allowedOn',[hi('possession',55,10),gap('allowedOn',-1)]],
    ['low-possession-defence','strong','낮은 점유율에도 상대의 박스 안 시도를 억제','defence','allowedInside',[lo('possession',45,10),gap('allowedInside',-1)]],
    ['penalties-and-cards','weak','경고와 퇴장이 함께 잦음','discipline','red',[gap('yellows',1),gap('red',1)]],
    ['goalless-heavy-loss','weak','무득점과 큰 점수 차 패배가 모두 잦음','outcome','wideLoss',[gap('blank',1),gap('wideLoss',1)]],
    ['wins-with-clean','strong','다득점 승리와 무실점이 반복됨','outcome','clean',[hi('wideWin',.24,.38),gap('clean',1)]],
    ['first-but-no-hold','weak','선제골 우세에도 이후 승리로 이어지지 않음','lead','leadWin',[gap('first',1),lo('leadWin',.45,.30)]],
    ['first-but-draw','weak','선제 득점 비율이 높지만 무승부도 잦음','lead','leadWin',[gap('first',1),hi('draw',.37,.32),lo('leadWin',.52,.33)]],
    ['early-concede-comeback','strong','초반 실점이 잦아도 선제 실점 후 역전승에 강함','comeback','comeback',[gap('allow0',1),hi('comeback',.39,.35)]],
    ['slow-attack-rebound','strong','초반보다 막판에 득점 우세가 뚜렷함','timing','score5',[gap('score0',-1),gap('score5',1)]],
    ['aerial-heading-scoring','strong','공중볼 경합 우세가 헤딩 슈팅 성과와 함께 나타남','공중볼','aerial',[gap('aerial',1),gap('headerFinish',1)]],
    ['passing-link-breakdown','weak','전체 패스와 스루패스 성공률이 함께 낮음','패스','through',[gap('pass',-1),gap('through',-1)]],
    ['long-short-balance','strong','짧은 패스와 롱패스 성공률이 함께 우세','패스','short',[gap('short',1),gap('long',1)]],
    ['carry-and-pass','strong','드리블 돌파와 패스 연결이 함께 우세','드리블','dribble',[gap('dribble',1),gap('pass',1)]],
    ['midfield-control','strong','볼 경합과 숏패스 연결에서 함께 앞섬','볼 경합','duel',[gap('duel',1),gap('short',1)]],
    ['failed-carry-possession','weak','높은 점유율에도 드리블 성공률 열세','드리블','dribble',[hi('possession',55,10),gap('dribble',-1)]],
    ['blocked-into-goals','weak','슈팅 블락 성공률이 낮고 박스 안 슈팅 허용이 많음','defence','block',[gap('block',-1),gap('allowedInside',1)]],
    ['defence-without-fouls','strong','상대 슈팅을 억제하며 반칙도 적음','defence','allowedShots',[gap('allowedShots',-1),gap('fouls',-1)]],
    ['unforced-turnovers','weak','볼 경합과 짧은 패스 성공률이 함께 낮음','볼 경합','duel',[gap('duel',-1),gap('short',-1)]],
    ['less-tackle-more-intercept','strong','태클 시도는 적고 가로채기 기록은 많음','tackle','intercepts',[gap('tackles',-1),gap('intercepts',1)]],
    ['sustained-attack','strong','전반 초반과 후반 막판 모두 득점 우세','timing','score5',[gap('score0',1),gap('score5',1)]],
    ['both-halves-leak','weak','경기 초반과 막판 모두 실점 경기 빈도 열세','timing','allow5',[gap('allow0',1),gap('allow5',1)]],
    ['deep-less-possession','weak','낮은 점유율과 박스 안 슈팅 과다 허용','defence','allowedInside',[lo('possession',45,10),gap('allowedInside',1)]],
    ['finish-on-passes','strong','침투 패스 정확도와 박스 안 득점률이 함께 우세','finish','insideFinish',[gap('through',1),gap('insideFinish',1)]]

  ];
  // Each window has different observations. Pair same-window attack/defence only.
  windows.forEach((label,i)=>{
    patterns.push(
      ['window-defence-'+i,'weak',label+' 실점 빈도와 전체 실점 내 비중이 높음','allowTime','allow'+i,[gap('allow'+i,1,.8),hi('timeShare'+i,i===5?.38:.31,.30)]],
      ['window-outplayed-'+i,'weak',label+' 상대보다 득점 경기가 적고 실점 경기가 많음','timing','allow'+i,[gap('allow'+i,1,.75),gap('score'+i,-1,.75)]],
      ['window-dominant-'+i,'strong',label+' 상대보다 득점 경기가 많고 실점 경기가 적음','timing','score'+i,[gap('allow'+i,-1,.75),gap('score'+i,1,.75)]]
    );
  });
  const areas=[
    ['공격 전개',['shots','insideShots','onShots','corners','forwardRating']],
    ['골 결정력',['accuracy','finish','onFinish','insideFinish']],
    ['패스 능력',['pass','short','long','through','driven','lob']],
    ['볼 컨트롤',['dribble','duel','midfieldRating']],
    ['수비 능력',['against','allowedOn','allowedInside','block','tackle','defenderRating']],
    ['공중볼 능력',['aerial','headerFinish','headerAgainst']],
    ['경기 운영',['first','leadWin','leadLoss','comeback']],
    ['시간대별 성과',['score0','score3','score5','allow0','allow3','allow5']],
    ['경기 안정성',['blank','concede2','wideLoss']],
    ['승부 능력',['close','lastWinner','wideWin']]
  ];
  function axes(values) {
    return areas.map(([name,ids])=>{
      const available=ids.map(id=>[byId[id],values[id]]).filter(([,v])=>v);
      const score=available.length<2?null:Math.round(mean(available.map(([d,v])=>Math.max(0,Math.min(100,50+20*d.direction*v.delta/d.gap)))));
      return [name,score];
    });
  }
  function item(def,v,side,mode,details) {
    const weak=side==='weak', comparison=details?.comparison||'같은 경기 상대';
    const strength=(def.direction||1)*v.delta/def.gap;
    const association=v.association&&Math.abs(v.association.win-v.association.loss)>=def.gap*.6?v.association:null;
    const associationText=association?' · 승리 '+fmt(association.win,def.rate)+' / 패배 '+fmt(association.loss,def.rate):'';
    const action=def.fix?.[mode==='52'?1:0]||coach.attack[mode==='52'?1:0];
    const score=details?.score??(Math.min(3,Math.abs(strength))*.65+Math.min(0.2,v.n/200)+(association?.losses>=5?.12:0));
    return {id:details?.id||def.id+'-'+side,version,mode,n:v.n,otherN:v.otherN,attempts:v.attempts,otherAttempts:v.otherAttempts,
      comparison,score,association,signals:details?.signals||[def.id],unit:def.label,group:details?.group||def.group,
      confidence:v.n>=20&&score>=1.1?'높음':'보통',severity:weak?(score>=1.45?'높음':'보통'):null,
      [side]:details?.title||def.label+(weak?' 열세':' 우세'),
      desc:(details?.evidence||[def.label+' '+fmt(v.a,def.rate)+' · '+comparison+' '+fmt(v.b,def.rate)].join(''))+' · '+v.n+'경기'+associationText,
      me:v.a,opp:v.b,oppLabel:comparison,fmt:x=>fmt(x,def.rate),max:def.rate?1:undefined,
      fix:action,sfix:'최근 경기에서 '+def.label+'의 우세가 확인됐어요.'};
  }
  const trendIds=['goals','shots','insideShots','onFinish','insideFinish','pass','through','long','dribble','duel','tackle','against','allowedOn'];
  function addTrends(rows,mode,pool) {
    if(rows.length<20||rows.slice(0,20).some(x=>!Number.isFinite(x.date)))return;
    const recent=rows.slice(0,10), previous=rows.slice(10,20);
    if(recent.at(-1).date<=previous[0].date)return;
    for(const id of trendIds){
      const def=byId[id], a=measure(def,recent), b=measure(def,previous);
      if(!a||!b)continue;
      const change=(a.a-b.a)*def.direction;
      if(Math.abs(change)<def.gap*1.35)continue;
      if(Math.abs(a.delta-b.delta)<def.gap*.7)continue;
      const side=change>0?'strong':'weak';
      if(side==='weak'&&def.direction*a.delta>-def.gap*.45)continue;
      if(side==='strong'&&def.direction*a.delta<def.gap*.45)continue;
      const title='최근 10경기 '+def.label+(side==='weak'?' 하락':' 개선');
      const evidence='최근 10경기 '+fmt(a.a,def.rate)+' · 직전 10경기 '+fmt(b.a,def.rate);
      pool[side].push(item(def,{...a,b:b.a,delta:a.a-b.a},side,mode,{id:'trend-'+id+'-'+side,title,evidence,group:def.group,comparison:'직전 10경기',score:1.03,signals:[id]}));
    }
  }
  function groupOutcomes(records) {
    const counts=new Map();
    for(const r of records){
      if(!r.name)continue;
      const x=counts.get(r.name)||{name:r.name,n:0,w:0};
      x.n++;x.w+=+r.won;counts.set(r.name,x);
    }
    return [...counts.values()];
  }
  function categoryEvidence(groups,mode,group,label,min) {
    const total=groups.reduce((n,x)=>n+x.n,0), wins=groups.reduce((n,x)=>n+x.w,0);
    const def=metric(group,label,'운영 비교',.25,1,()=>null,1,coach.form);
    return groups.flatMap(({name,n,w})=>{
      const otherN=total-n, otherWins=wins-w;
      if(n<min||otherN<min)return [];
      const a=w/n,b=otherWins/otherN,delta=a-b;
      if(Math.abs(delta)<def.gap)return [];
      const side=delta<0?'weak':'strong';
      return [{side,entry:item(def,{a,b,delta,n,otherN,attempts:n,otherAttempts:otherN},side,mode,
        {id:def.id+'-'+name+'-'+side,group,title:name+' 상대 승률 '+(side==='weak'?'열세':'우세'),
         evidence:name+' 상대 '+w+'승 / '+n+'경기 · 다른 상대 '+otherWins+'승 / '+otherN+'경기',
         comparison:'나머지 확인된 상대',signals:[def.id],score:.95})}];
    });
  }
  function addContext(rows,mode,formation,pool) {
    if(rows.length<20)return;
    if(mode==='52'&&typeof formation==='function'){
      const records=rows.flatMap(row=>{
        const players=row.opp.player;
        if(players.length!==11||players.some(p=>!role(p.pos)))return [];
        const name=formation(players);
        return /^\d+(?:-\d+)+$/.test(name)?[{name,won:row.result==='승'}]:[];
      });
      for(const x of categoryEvidence(groupOutcomes(records),mode,'formation','상대 포메이션별 승률',10))pool[x.side].push(x.entry);
    }
    if(mode==='50'){
      const controller={keyboard:'키보드',pad:'패드',gamepad:'패드','game pad':'패드',controller:'패드'};
      const records=rows.map(r=>{
        const key=String(r.opp.detail.controller||'').toLowerCase().trim();
        return {name:Object.hasOwn(controller,key)?controller[key]:null,won:r.result==='승'};
      });
      for(const x of categoryEvidence(groupOutcomes(records),mode,'controller','상대 입력 장치별 승률',12))pool[x.side].push(x.entry);
    }
  }
  function addTeamcolors(diagnosis, groups) {
    if(diagnosis.n<20)return diagnosis;
    const known=groups.filter(x=>!x.name.endsWith(' (동률)')&&x.n>0);
    const matches=categoryEvidence(known,diagnosis.mode,'teamcolor','상대 팀컬러별 승률',10);
    if(!matches.length)return diagnosis;
    const merge=side=>[...diagnosis[side].filter(x=>x.group!=='teamcolor'),
      ...matches.filter(x=>x.side===side).map(x=>x.entry).sort((a,b)=>Math.abs(b.me-b.opp)-Math.abs(a.me-a.opp)||b.n-a.n).slice(0,1)]
      .sort((a,b)=>b.score-a.score||b.n-a.n||a.id.localeCompare(b.id));
    const weak=merge('weak'),strong=merge('strong');
    return {...diagnosis,weak,strong,recommendation:weak[0]?.fix||diagnosis.recommendation};
  }
  function analyze(matches, mode, sample=false, formation=null) {
    mode=String(mode);
    const rows=normalize(matches,mode),n=rows.length;
    const validScores=rows.filter(r=>r.me.goal!==null&&r.opp.goal!==null);
    const record={n,w:rows.filter(r=>r.result==='승').length,d:rows.filter(r=>r.result==='무').length,l:rows.filter(r=>r.result==='패').length};
    const values={};
    if(!sample&&n>=10)for(const d of defs){const v=measure(d,rows);if(v)values[d.id]=v}
    const style=selectStyle(values,n,mode,sample,rows), scores=axes(values), rated=scores.map(x=>x[1]).filter(Number.isFinite);
    const comparisonCoverage=Object.keys(values).length;
    const profile={axes:scores,coverage:rated.length,overall:rated.length>=6?Math.round(mean(rated)):null,basis:'같은 경기 상대와 비교'};
    const pool={weak:[],strong:[]};
    const step=mode==='52'?1:.95;
    if(n>=15&&!sample){
      for(const def of defs){
        const v=values[def.id];if(!v||!def.direction)continue;
        if(v.repeat!=null&&v.repeat<(def.rate?.28:.34))continue;
        if(v.latest!=null&&v.latest*v.delta<-def.gap*Math.abs(v.delta)*.4)continue;
        const dir=v.delta*def.direction;
        if(Math.abs(dir)<def.gap*step)continue;
        const side=dir<0?'weak':'strong';
        pool[side].push(item(def,v,side,mode));
      }
      for(const [id,side,title,group,primary,criteria] of patterns){
        const tests=criteria.map(c=>check(c,values,mode));
        if(tests.some(x=>!x))continue;
        const evidence=tests.map(t=>describe(t.id,values[t.id])).join(' / ');
        pool[side].push(item(byId[primary],values[primary],side,mode,{id,group,title,evidence,signals:tests.map(t=>t.id),score:1.1+mean(tests.map(t=>t.score))+.12*(tests.length-2)}));
      }
    }
    if(!sample){addTrends(rows,mode,pool);addContext(rows,mode,formation,pool)}
    // Keep the strongest supported issue per group and suppress duplicate evidence.
    const dedupe=(items,against=[])=>{
      const result=[],groups=new Set();
      items.sort((a,b)=>b.score-a.score||b.n-a.n||a.id.localeCompare(b.id));
      for(const x of items){
        const overlap=y=>x.signals.some(k=>y.signals.includes(k));
        if(groups.has(x.group)||result.some(overlap)||against.some(y=>x.unit===y.unit))continue;
        groups.add(x.group);result.push(x);
      }
      return result;
    };
    const weak=dedupe(pool.weak),strong=dedupe(pool.strong,weak);
    const lowResult=n>=10&&record.w/n<.40&&record.l>=Math.max(5,record.w+2);
    const win=n?record.w/n:null;
    const note=n<10?'유효 경기가 더 모이면 반복되는 약점을 점검할 수 있어요.':
      lowResult?'최근 유효 '+n+'경기에서 '+record.w+'승 '+record.d+'무 '+record.l+'패로 개선이 필요해요. 현재 표본에서 뚜렷한 단일 원인을 판단하기는 어려워요.':
      '현재 확인한 지표에서는 반복되는 뚜렷한 열세가 확인되지 않았어요.';
    const recommendation=weak[0]?.fix||(lowResult?(mode==='52'?coach.form[1]:coach.defence[0]):null);
    return {version,mode,n,record,style,weak,strong,profile,win,lowResult,note,recommendation,comparisonCoverage,validScoreMatches:validScores.length,
      confidence:n<10?'보류':n>=20&&comparisonCoverage>=12?'높음':'보통'};
  }
  const catalog = {trends:trendIds.slice(),styles:styles.map(([id,name,group,art])=>({id,name,group,art})),
    metrics:defs.map(({id,label,direction,group})=>({id,label,direction,group})),
    patterns:patterns.map(([id,side,name])=>({id,side,name}))};
  return {analyze,addTeamcolors,catalog};
})();
if (typeof module!=='undefined' && module.exports) module.exports=FGMatchDiagnosis;
