"""Owner-only timer. Never called from the quiz request path."""
import json
import pathlib
import random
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
 from owner o left join lateral study_ready(o.id) r on true group by o.id
), candidates as (
 select l.word,l.id,l.d from learned l join stock s using(id)
 where s.ai<90 and (s.ai<60 or (s.fresh<12 and (l.reviewed at time zone 'Asia/Shanghai')::date=l.d))
 and (l.reviewed>now()-interval '48 hours' or exists(
   select 1 from study_form_items f where f.owner_id=l.id and f.answered_at>now()-interval '48 hours'))
 and not exists(select 1 from study_form_items f where f.owner_id=l.id and f.word=l.word
   and greatest(f.day,study_learning_day_v7(f.answered_at))>study_learning_day_v7(now())-30)
 and not exists(select 1 from study_prior_targets t where t.owner_id=l.id and t.word=l.word)
 and not exists(select 1 from study_generated g where g.owner_id=l.id and g.word=l.word
    and not exists(select 1 from study_form_items f where f.owner_id=l.id and f.sentence=g.sentence))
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
                response_format={'type':'json_object'}, max_tokens=1800,
                messages=[{'role':'system','content':instructions},
                          {'role':'user','content':json.dumps(data,ensure_ascii=False)}])
    req = urllib.request.Request('https://api.deepseek.com/chat/completions',
        json.dumps(body).encode(),{'Authorization':'Bearer '+key,'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=75) as res:
        return json.loads(json.load(res)['choices'][0]['message']['content'])['items']


def valid(row, words):
    if not isinstance(row,dict) or not all(isinstance(row.get(k),str) for k in ('word','sentence','answer')):
        return False
    word, sentence, wrong = row['word'],row['sentence'],row.get('wrong')
    if not isinstance(wrong,list) or len(wrong)!=3 or word not in words:
        return False
    options=[row['answer'],*wrong]
    tokens=re.findall(r"[A-Za-z]+(?:[-'][A-Za-z]+)*",sentence.lower())
    return (32<=len(sentence.split())<=45 and 32<=len(tokens)<=45 and tokens.count(word)==1
            and bool(re.fullmatch(r"""[A-Z][a-zA-Z ,;:'"-]{100,490}\.""",sentence))
            and all(isinstance(v,str) and re.fullmatch('[一-鿿]{2,14}',v) for v in options)
            and len(set(options))==4)


def generate(key, words):
    rows=complete(key,'''为每个英文词写一道原创英语阅读词义辨析题。只返回 JSON
    {"items":[{"word":"原词","sentence":"...","answer":"正确中文义","wrong":["干扰义","干扰义","干扰义"]}]}。
    一题一个完整自然的英文长句，36到42个以空格分隔的英语单词，仅用 ASCII 英文字母和基本标点，
    句号结尾。原词必须独立原样出现且只出现一次，不变形。采用学术、报道、社会科学等多样题材，
    运用嵌套从句和因果、让步或转折，答案需结合前后文推断，不直接下定义。四项均为2到14个纯汉字，
    词性相同，长度接近，干扰项合理但在此语境下明确错误，利用一词多义，保证唯一解。至少两个干扰项与句子主题相关，
    可以误导只读局部的读者，避免三个干扰项全属于同一无关领域。''',words)
    questions=[]
    for row in rows:
        if not valid(row,words) or any(q['word']==row['word'] for q in questions):
            continue
        choices=[row['answer'],*row['wrong']]
        random.shuffle(choices)
        questions.append(dict(word=row['word'],sentence=row['sentence'],choices=choices))
    if not questions:
        return []
    checks=complete(key,'''独立为每道英语阅读题选择语境中唯一正确的中文选项，逐字抄写。
    如果英文不自然、缺少复杂从句、干扰项不合理、词性不一致、多个选项可接受或无解，answer 留空。
    仅返回 JSON {"items":[{"word":"原词","answer":"选项原文"}]}。''',questions)
    accepted=[]
    for q in questions:
        row=next(r for r in rows if valid(r,words) and r['word']==q['word'])
        if [c.get('answer') for c in checks if isinstance(c,dict) and c.get('word')==q['word']]==[row['answer']]:
            accepted.append({k:row[k] for k in ('word','sentence','answer','wrong')})
    return accepted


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
     insert into study_generated(owner_id,word,sentence,answer,distractors)
     select '{owner}',a.word,a.sentence,a.answer,a.wrong from
       jsonb_to_recordset(convert_from(decode('{payload}','hex'),'UTF8')::jsonb)
       as a(word text,sentence text,answer text,wrong text[])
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
