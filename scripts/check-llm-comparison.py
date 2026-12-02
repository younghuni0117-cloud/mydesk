import json,re
from html.parser import HTMLParser
from urllib.parse import urlparse
x=json.load(open('docs/data/llm-comparison-20261202.json')); p=x['post']; models=x['models']
assert len({m['name'] for m in models})==len(models)==54
assert len(p['title'])<=160 and len(p['summary'])<=500 and len(p['body'].encode())<1024*1024
assert all(urlparse(s['url']).scheme=='https' for s in x['sources'])
assert all(len(m['scores'])==13 and all(isinstance(v,int) and 1<=v<=5 for v in m['scores']) for m in models)
assert all(m['source'] and all(1<=n<=len(x['sources']) for n in m['source']) for m in models)
assert all(m.get(k) for m in models for k in ['name','family','date','arch','total','active','tokens','context','modal','license'])
assert all(m['scores'][7]==1 for m in models if '이미지' not in m['modal'])
assert all(m['scores'][12]==1 for m in models if m['type']=='상용 API')
assert 'data:' not in p['body'] and 'javascript:' not in p['body']
allowed=set(re.search(r"const tags=new Set\('([^']+)'",open('blog-content.mjs').read()).group(1).split())
class Check(HTMLParser):
 def __init__(self): super().__init__();self.stack=[];self.ids=set();self.anchors=[];self.tables=[];self.row=None;self.in_table=False;self.width=None
 def handle_starttag(self,tag,attrs):
  assert tag in allowed,tag
  a=dict(attrs)
  assert not any(k.startswith('on') or k=='style' for k in a),a
  if 'id' in a: assert a['id'] not in self.ids;self.ids.add(a['id'])
  if 'href' in a:
   if a['href'].startswith('#'): self.anchors.append(a['href'][1:])
   else: assert urlparse(a['href']).scheme=='https'
  if tag=='table': self.width=None;self.in_table=True;self.tables.append(0)
  if tag=='tr': self.row=0
  if tag in ['td','th']: self.row+=1
  if tag not in ['br','hr','img']:self.stack.append(tag)
 def handle_endtag(self,tag):
  assert self.stack and self.stack[-1]==tag,(tag,self.stack[-5:]);self.stack.pop()
  if tag=='tr':
   if self.width is None:self.width=self.row
   assert self.row==self.width,(self.row,self.width)
   self.tables[-1]+=1
  if tag=='table': self.in_table=False
c=Check();c.feed(p['body']);assert not c.stack;assert all(a in c.ids for a in c.anchors)
assert len(c.tables)>=15
by={m['name']:m for m in models}
assert by['gpt-oss-120b']['p']==117 and by['gpt-oss-120b']['active']=='5.1B'
assert by['Gemma 4 E2B']['p']==5.1
assert by['DeepSeek-R1-0528-Qwen3-8B']['download'].startswith('deepseek-r1:8b')
assert by['DeepSeek-V4.1-Flash-1017'].get('p') is None
assert all(x in p['body'] for x in ['AIME 2024','AIME 2026','MMMU-Pro','HumanEval','SWE-bench Verified','BFCL v4','KV Cache','최소 RAM은 실측하지 않았으므로'])
print(json.dumps({'models':len(models),'sources':len(x['sources']),'tables':len(c.tables),'table_rows':sum(c.tables),'bytes':len(p['body'].encode()),'safe_html':'PASS','data_checks':'PASS'}))
