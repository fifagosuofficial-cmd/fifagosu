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
    assert DOMAIN+f'/cards/{cid}/' not in (out/'sitemap.xml').read_text('utf-8')


def test_previous_detail_urls_remain_when_the_default_catalog_changes(tmp_path):
    data = tmp_path / "data"
    ids = [100004000 + i * 200 for i in range(61)]
    previous = ids[0]

    def put(name, value):
        p = data / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(value), encoding="utf-8")

    put("index.json", {"c": {str(cid): [120+i, "CF", 32, 1000, 10, 1] for i, cid in enumerate(ids)}})
    put("meta/spid.json", [{"id": cid, "name": f"선수 {i}"} for i, cid in enumerate(ids)])
    put("list/0.json", {str(previous): {"spid":previous, "price":[1000]*13, "at":"2026-12-18"}})
    put("detail/0.json", {str(previous): {"spid":previous, "stats":{key:120 for key, _ in build.CARD_STAT_LABELS}, "at":"2026-12-18"}})
    sitemap = tmp_path / "previous.xml"
    sitemap.write_text(f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{DOMAIN}/cards/{previous}/</loc></url></urlset>', encoding="utf-8")
    retained = build.previously_published_cards(sitemap, DOMAIN)
    featured, details, _, _ = build.initial_cards(data, previous_ids=retained)
    assert len(featured) == 60
    assert previous not in {card["id"] for card in featured}
    assert [card["id"] for card in details] == [previous]
