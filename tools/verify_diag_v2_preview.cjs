const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function run() {
  const base = new URL(process.argv[2]);
  assert.match(base.hostname, /\.fifagosu\.pages\.dev$/);
  const browser = await chromium.launch();
  const origin = 'https://fifagosu.com';
  const gameData = new Map();
  try {
    const context = await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
    // The preview secret is optional. Only read the two public match endpoints for this live regression.
    await context.route(url => url.origin===base.origin && ['/api/summary','/api/matches'].includes(url.pathname), async route => {
      const url = new URL(route.request().url());
      const key = url.pathname + url.search;
      if(!gameData.has(key)){
        const response = await context.request.get(origin + key,{timeout:20000,maxRetries:2});
        gameData.set(key,{status:response.status(),contentType:'application/json',body:await response.body()});
      }
      await route.fulfill(gameData.get(key));
    });
    for(let sheet=0;sheet<3;sheet++){
      const result=await context.request.get(new URL('/assets/report/stadium-v2-'+sheet+'.png',base).href);
      assert.equal(result.status(),200);
      const png=await result.body();
      assert.equal(png.subarray(1,4).toString(),'PNG');
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[768,768]);
    }
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(new URL('/diag',base).href,{waitUntil:'domcontentloaded',timeout:45000});
    await page.getByRole('button',{name:'감독모드',exact:true}).click();
    await page.locator('#dNick').fill('Lampard8');
    const start = Date.now();
    await page.getByRole('button',{name:'진단하기'}).click();
    const typeButton = page.getByRole('button',{name:'플레이스타일 분석 근거 보기'});
    await typeButton.waitFor({state:'visible',timeout:65000});
    const reportMs = Date.now() - start;
    const style = (await typeButton.locator('b').innerText()).trim();
    const summary = (await page.locator('#dSum').innerText()).replace(/\s+/g,' ').trim();
    const tips = (await page.locator('#dTip').innerText()).replace(/\s+/g,' ').trim();
    const cards = await page.locator('#dCards h3').allTextContents();
    assert.match(summary,/\d+승 \d+무 \d+패/);
    const score=summary.match(/(\d+)승 (\d+)무 (\d+)패/);
    if(Number(summary.match(/승률\s+(\d+)%/)?.[1])<40 && +score[3]>=Math.max(5,+score[1]+2))assert.match(tips,/개선이 필요/);
    await typeButton.click();
    await page.locator('#dStyleDialog[open]').waitFor({state:'visible'});
    const evidence = await page.locator('#dStyleDetail').innerText();
    assert.match(evidence,/경기력 평가/);
    assert.match(evidence,/골 결정력/);
    assert.equal(await page.locator('#dStyleName').innerText(),style);
    await page.locator('#dStyleDialog').getByRole('button',{name:'닫기'}).click();
    await page.setViewportSize({width:390,height:844});
    const toggle = page.getByRole('button',{name:'다크 모드로 보기'});
    if(await toggle.count())await toggle.click();
    await page.getByRole('button',{name:/내 스쿼드 분석 결과표/}).click();
    const save = page.locator('#dImageDownload');
    await page.waitForFunction(()=>!document.querySelector('#dImageDownload').disabled,{},{timeout:12000});
    const image = await page.locator('#dImageCanvas').evaluate(c=>({w:c.width,h:c.height,color:[...c.getContext('2d').getImageData(20,20,1,1).data]}));
    assert.deepEqual([image.w,image.h],[1080,1716]);
    assert.equal(image.color[3],255);
    assert.equal(await page.locator('#dImageNick').isChecked(),false);
    const [event] = await Promise.all([page.waitForEvent('download'),save.click()]);
    const saved = await event.path();
    assert.equal(fs.readFileSync(saved).subarray(1,4).toString(),'PNG');
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({mode:'52',sample:'public 30 matches',style,summary,tips,cards,reportMs,image:{w:image.w,h:image.h},download:event.suggestedFilename()}));
  } finally {
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1});
