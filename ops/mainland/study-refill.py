"""Owner-only timer. Never called from the quiz request path."""
import json
import pathlib
import re
import subprocess
import urllib.request
import uuid

# Reserve budget before contacting the provider, including for failed calls.
# Top up after recent activity. Above 60, leave room for 12 fresh items/day.
RESERVE = """
with owner as (
 select owner_id id,(now() at time zone 'Asia/Shanghai')::date d
 from personal_todo_workspace where personal_todo_owner_active(owner_id) limit 1
), learned as materialized (
 select o.*,l.* from owner o cross join lateral study_recent_words(o.id) l
), stock as materialized (
 select o.id,count(r.created_at) ai,count(*) filter(where (r.created_at at time zone 'Asia/Shanghai')::date=o.d) fresh
 from owner o left join lateral study_read_available(o.id) r on true group by o.id
), candidates as (
 select l.word,l.id,l.d from learned l join stock s using(id)
 where s.ai<90 and (s.ai<60 or (s.fresh<12 and (l.reviewed at time zone 'Asia/Shanghai')::date=l.d))
 and (l.reviewed>now()-interval '48 hours' or exists(
   select 1 from study_form_items f where f.owner_id=l.id and f.answered_at>now()-interval '48 hours') or exists(select 1 from study_readings r where r.owner_id=l.id and r.graded_at>now()-interval '48 hours'))
 and not exists(select 1 from study_form_items f where f.owner_id=l.id and f.word=l.word
   and greatest(f.day,study_learning_day_v7(f.answered_at))>study_learning_day_v7(now())-30)
 and not exists(select 1 from study_prior_targets t where t.owner_id=l.id and t.word=l.word)
 and not exists(select 1 from study_readings r where r.owner_id=l.id and r.word=l.word
    and (r.grade is null or study_learning_day_v7(r.graded_at)>study_learning_day_v7(now())-30))
 order by (l.reviewed>now()-interval '24 hours') desc,random()
 limit (select least(5,90-ai) from stock)
), batch as (
 insert into study_generation_budget(owner_id,day,batches)
 select distinct id,d,1 from candidates
 on conflict(owner_id,day) do update set batches=study_generation_budget.batches+1
 where study_generation_budget.batches<12 returning owner_id
)
select json_build_object('owner',id,'words',json_agg(word)) from candidates
join batch on id=owner_id group by id;
"""

def sql(query):
    run = subprocess.run(['docker','exec','-i','context-reader-postgres-1','psql',
                          '-XqAt','-v','ON_ERROR_STOP=1','-U','postgres'],
                         text=True,input="set statement_timeout='10s';\n"+query,
                         capture_output=True, timeout=20)
    if run.returncode:
        raise RuntimeError('study database operation failed')
    return json.loads(run.stdout.strip() or 'null')


def complete(key, instructions, data):
    body = dict(model='deepseek-flash', thinking={'type':'disabled'},
                response_format={'type':'json_object'}, max_tokens=2800,
                messages=[{'role':'system','content':instructions},
                          {'role':'user','content':json.dumps(data,ensure_ascii=False)}])
    req = urllib.request.Request('https://api.deepseek.com/chat/completions',
        json.dumps(body).encode(),{'Authorization':'Bearer '+key,'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=75) as res:
        return json.loads(json.load(res)['choices'][0]['message']['content'])['items']


FIELDS = ('word','sentence','prompt','translation','meaning','reasoning')


def valid(row, words):
    if not isinstance(row,dict) or not all(isinstance(row.get(k),str) for k in FIELDS):
        return False
    word,sentence=row['word'],row['sentence']
    tokens=re.findall(r"[A-Za-z]+(?:[-'][A-Za-z]+)*",sentence.lower())
    links=set(tokens).intersection("although though despite whereas while unless because since whether even those only yet however before after until if once without rather instead".split())
    clauses=set(tokens).intersection("who whose whom which that what when where how why".split())
    return (word in words and 36<=len(sentence.split())<=45 and 36<=len(tokens)<=45
            and tokens.count(word)==1 and links and clauses and len(links|clauses)>=2
            and bool(re.fullmatch(r"""[A-Z][a-zA-Z ,;:'"-]{120,490}\.""",sentence))
            and all(lo<=len(row[k])<=hi and re.search('[一-鿿]',row[k])
                    for k,lo,hi in [('prompt',9,110),('translation',25,230),('reasoning',16,220),('meaning',2,40)])
            and row['prompt'].endswith(('？','?')) and not re.search(r'[ABCD][.、)]|什么意思|何意',row['prompt']))


def generate(key, words):
    rows=complete(key,'''每个词写一道中高难度英语深度阅读题，目标 B2+ 至 C1，原创，题材多样。只输出 JSON
    {"items":[{"word":"原词","sentence":"英文句子","prompt":"中文开放问题？","translation":"整句准确中文翻译","meaning":"目标词在此处的中文义","reasoning":"直接回答问题并指出英文线索与逻辑"}]}。
    每题一个信息密度高的英文长难句，目标45个词。必须展开三个分句，每个分句约15个单词，必须有明确的限定条件或反事实推理。不要压缩细节，只用 ASCII 字母、空格和基本标点，句号结尾，独立原词只出现一次，不变形。
    每句至少包含一个从句标记 which, who, that, what, how 等，同时至少一个逻辑标记 although, whereas, unless, while, because, despite, if 等。
    使用嵌套从句、让步、条件、隐含因果或范围限制，主题多样，不堆砌生僻词。问题用简洁自然的中文，不得翻译出目标词。问题必须围绕目标词所在的核心逻辑，
    必须整合至少两处分散信息才能作答，不能仅凭词义回答，不要备选项、是非题或泄露答案。reasoning先用中文答题，再结合原句关键词解释。不得输出额外字段。''',words)
    good={}
    for row in rows:
        if valid(row,words):
            good[row['word']]={k:row[k] for k in FIELDS}
    if not good:
        return []
    checks=complete(key,'''作为严格的英语阅读审题人，独立推断每句逻辑并核对参考答案。只输出 JSON
    {"items":[{"word":"原词","level":"B2+或C1或reject","pass":true}]}。
    只接受中等偏难至难的自然英文，必须有真实从句和跨分句推理。若只认目标词就能作答、问题泄题或含混、
    明显过易或不通顺、翻译或词义有实质错误、reasoning没有回答问题或没指出依据，pass 必须为 false。''',list(good.values()))
    return [row for word,row in good.items() if
            [c.get('pass') is True and c.get('level') in ('B2+','C1')
             for c in checks if isinstance(c,dict) and c.get('word')==word]==[True]]


def main():
    env=pathlib.Path(__file__).with_name('.env.runtime').read_text().splitlines()
    key=next(line.split('=',1)[1].strip().strip("'\"") for line in env if line.startswith('DEEPSEEK_API_KEY='))
    if not key:
        raise RuntimeError('provider unavailable')
    job=sql(RESERVE)
    if not job:
        return
    owner=str(uuid.UUID(job['owner']))
    rows=generate(key,job['words'])
    # Never interpolate provider text as SQL. Only hex JSON and a parsed UUID.
    payload=json.dumps(rows,ensure_ascii=False).encode().hex()
    count=sql(f"""
    with saved as (
     insert into study_readings(owner_id,word,sentence,prompt,translation,meaning,reasoning)
     select '{owner}',a.word,a.sentence,a.prompt,a.translation,a.meaning,a.reasoning from
       jsonb_to_recordset(convert_from(decode('{payload}','hex'),'UTF8')::jsonb)
       as a(word text,sentence text,prompt text,translation text,meaning text,reasoning text)
     join study_recent_words('{owner}') l using(word)
     where personal_todo_owner_active('{owner}')
     on conflict do nothing returning 1
    ) select count(*) from saved;
    """)
    print('Requested',len(job['words']),'saved',count)


if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        raise SystemExit('Quiz refill failed: '+type(exc).__name__+' '+str(getattr(exc,'code',''))) from None
