"""Validate open comprehension prompts and the independent difficulty review."""
import runpy
from pathlib import Path
from unittest.mock import patch

worker=runpy.run_path(str(Path(__file__).resolve().parents[1]/'ops/mainland/study-refill.py'))
generate=worker['generate']
row=dict(word='offset',meaning='抵消',prompt='为什么销量增加仍未改善利润？',
         translation='虽然销售量在增加，但公司并没有从中获益，因为运输成本的上涨抵消了材料节省的费用。',
         reasoning='运输成本吞噬了节约的部分。Although 表示让步，必须区分销量和利润。',
         sentence='Although sales of the new product had risen sharply, the savings from cheaper materials barely offset the extra cost of transporting finished goods to remote towns where demand had doubled during the previous year, leaving profits unchanged.')
valid=worker['valid']
assert valid(row,['offset'])
for bad in [dict(sentence='This is short.'),dict(word='wrong'),dict(prompt='这个词在这里是什么意思？'),
            dict(sentence=row['sentence'].replace('materials','offset')),dict(meaning=''),dict(reasoning='不清楚')]:
    assert not valid({**row,**bad},['offset'])
for level,verdict in [('B1',True),('B2+',False),('C1',True),('B2+',True)]:
    def fake(key,prompt,data):
        if data==['offset']:
            return [row,row,{}]
        assert data==[row]
        return [{'word':'offset','level':level,'pass':verdict}]
    with patch.dict(generate.__globals__,complete=fake):
        assert generate(None,['offset'])==([row] if verdict and level!='B1' else [])
print('Study refill checks passed')
