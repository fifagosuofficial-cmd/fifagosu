import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("warm",Path(__file__).resolve().parents[1]/"tools/warm_boost_cache.py")
warm=importlib.util.module_from_spec(spec)
spec.loader.exec_module(warm)

def test_rotation_skips_fresh_and_invalid_candidates():
    pool=[[100000001,"A",100,[1000000,4000000,12000000]],[100000002,"B",110,[1000000,6000000,20000000]],[100000003,"C",120,[100000000000,400000000000]],[100000004,"D",120,[None,10]]]
    bonus=[0,0,1,2,4,6,8,11,15,17,19,21,24,27]
    result=warm.candidates(pool,{(110,1)},0,bonus,4)
    assert (100000002,1,110) not in result
    assert (100000001,1,100) in result
    assert (100000003,1,120) in result
    assert len(result)<=4
    assert all(1<=g<=12 for _,g,_ in result)


def test_coverage_transition_ignores_legacy_rows():
    rows=[{"spid":100000001,"grade":1},{"targetOvr":121,"grade":1}]
    assert warm.coverage_keys(rows) == {(121,1)}


def test_candidates_cover_unprofitable_conditions_for_simulator():
    pool=[[100000001,"A",100,[1000000,1000001]],[100000002,"B",101,[1000000,1000001]]]
    bonus=[0,0,1,2,4,6,8,11,15,17,19,21,24,27]
    result=warm.candidates(pool,set(),0,bonus,24)
    assert {(ovr,g) for _,g,ovr in result} == {(100,1),(101,1)}


def test_warm_prioritizes_profitable_high_value_conditions_over_low_ovr():
    bonus=[0,0,1,2,4,6,8,11,15,17,19,21,24,27]
    low=[[100000000+i,"low",58+i%4,[100,200,300]] for i in range(1,101)]
    high=[[200000001,"high",130,[10**10,4*10**10,10**11]],
          [200000002,"high2",135,[2*10**10,10**11,5*10**11]]]
    work=warm.candidates(low+high,set(),0,bonus,4)
    assert len(work)==4
    assert all(ovr>=130 for _,_,ovr in work[:3])
    assert any(ovr<100 for _,_,ovr in warm.candidates(low+high,set(),0,bonus,24))

def test_unattempted_conditions_are_preferred_to_expired_negatives():
    pool=[[100000001,"A",150,[100,200]],[100000002,"B",110,[100,200]],[100000003,"C",110,[100,200]]]
    bonus=[0,0,1,2,4,6,8,11,15,17,19,21,24,27]
    assert warm.candidates(pool,set(),0,bonus,1,{(110,1)}) == [(100000001,1,150)]
