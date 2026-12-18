import json
from test_domain_seo import build, DOMAIN
from bs4 import BeautifulSoup

def test_card_initial(tmp_path):
    data=tmp_path/'data'
    cid=100004000
    def put(name, value):
        p=data/name
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_text(json.dumps(value),encoding='utf-8')
    put('index.json',{'updated':'2026-12-18','c':{str(cid):[124,'CF',32,1000,10,1]}})
    put('meta/spid.json',[{'id':cid,'name':'테스트 <선수>'}])
    put('meta/seasonid.json',[{'seasonId':100,'className':'ICON'}])
    put('list/0.json',{str(cid):{'spid':cid,'price':[1000]*13,'at':'2026-12-18'}})
    put('detail/0.json',{str(cid):{'spid':cid,'stats':{k:124 for k,_ in build.CARD_STAT_LABELS},'at':'2026-12-18'}})
    out=tmp_path/'dist'
    assert build.main(['--data',str(data),'--out',str(out)])==0
    doc=BeautifulSoup((out/'cards.html').read_text('utf-8'),'html.parser')
    assert doc.select_one('#cRes a')['href']==f'/cards/{cid}/'
    detail=BeautifulSoup((out/f'cards/{cid}/index.html').read_text('utf-8'),'html.parser')
    assert len(detail.select('table tbody tr'))==47
    assert detail.select_one('link[rel=canonical]')['href']==DOMAIN+f'/cards/{cid}/'
    assert DOMAIN+f'/cards/{cid}/' in (out/'sitemap.xml').read_text('utf-8')
