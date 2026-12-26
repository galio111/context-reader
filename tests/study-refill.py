"""Offline contract for generated items and blinded review."""
import runpy
from pathlib import Path
from unittest.mock import patch

worker = runpy.run_path(str(Path(__file__).resolve().parents[1]/'ops/mainland/study-refill.py'))
generate = worker['generate']
row = dict(word='offset',answer='抵消',wrong=['转移','分摊','弥补损失'],
           sentence='Although the company had promised to keep prices unchanged, the savings from cheaper materials barely offset the extra cost of transporting finished goods to remote towns where demand had doubled during the previous year.')
valid = worker['valid']
assert valid(row,['offset'])
for bad in [dict(sentence='This is short.'),dict(word='wrong'),dict(wrong=['抵消']*3),
            dict(sentence=row['sentence'].replace('materials','offset')),dict(answer='A'),dict(wrong=['甲乙'])]:
    assert not valid({**row,**bad},['offset'])
for verdict in ['','分摊','抵消']:
    with patch.dict(generate.__globals__,complete=lambda *args: None):
        def fake(key,prompt,data):
            if data==['offset']:
                return [row,row,{}]
            assert len(data)==1 and set(data[0])=={'word','sentence','choices'}
            return [dict(word='offset',answer=verdict)]
        generate.__globals__['complete']=fake
        assert generate(None,['offset'])==([row] if verdict=='抵消' else [])
print('Study refill checks passed')
