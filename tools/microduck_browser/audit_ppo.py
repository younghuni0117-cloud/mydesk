"""Independent CPU PyTorch autograd/Adam reference for the explicitly defined JS PPO."""
import os,json,math
from pathlib import Path
os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1')
import torch
ROOT=Path(__file__).resolve().parents[2];torch.set_num_threads(1);assert torch.version.cuda is None
D=torch.float64
raw=json.loads((ROOT/'.microduck-validation/browser/ppo-audit-input.json').read_text());results=[]
def tensor(x):return torch.tensor(x,dtype=D)
def forward(w,sizes,x):
 offset=0
 for k,(ni,no) in enumerate(zip(sizes[:-1],sizes[1:])):
  matrix=w[offset:offset+(ni+1)*no].reshape(no,ni+1);x=matrix[:,0]+matrix[:,1:]@x;offset+=(ni+1)*no
  if k<len(sizes)-2:x=torch.nn.functional.elu(x)
 return x
for case in raw['cases']:
 s=case['before'];settings=s['settings'];actor=torch.nn.Parameter(tensor(s['actor']));critic=torch.nn.Parameter(tensor(s['critic']));std=torch.nn.Parameter(tensor(s['logStd']));params=[actor,critic,std];optim=[torch.optim.Adam([p],lr=settings['lr'],eps=1e-8) for p in params];rows=case['rows'];advantages=[];returns=[];nxt=0
 for r in reversed(rows):
  delta=r['reward']+settings['gamma']*(0 if r['terminated'] else r['nextValue'])-r['value'];nxt=delta+settings['gamma']*settings['lambda']*(0 if r['terminated'] or r['truncated'] else 1)*nxt;advantages.insert(0,nxt);returns.insert(0,nxt+r['value'])
 adv=tensor(advantages);adv=(adv-adv.mean())/torch.sqrt(adv.var(unbiased=False)+1e-8);random=s['random'];updates=[]
 def uniform():
  global random
  random=(random*1664525+1013904223)%4294967296;return(random+.5)/4294967296
 for iteration in range(3):
  losses=[];vlosses=[];entropy=[];maximum=0;clamped=0
  for epoch in range(settings['epochs']):
   order=list(range(len(rows)))
   for i in range(len(order)-1,0,-1):j=int(uniform()*(i+1));order[i],order[j]=order[j],order[i]
   for start in range(0,len(order),settings['minibatch']):
    ids=order[start:start+settings['minibatch']];policy=[];value=[];ent=[]
    for i in ids:
     row=rows[i];mu=forward(actor,s['actorSizes'],tensor(row['obs']));v=forward(critic,s['criticSizes'],tensor(row['obs']))[0];lp=(-.5*((tensor(row['z'])-mu)/torch.exp(std))**2-std-.5*math.log(2*math.pi)).sum();logratio=lp-row['logp'];maximum=max(maximum,abs(float(logratio.detach())));clamped+=int(abs(float(logratio.detach()))>30);ratio=torch.exp(torch.clamp(logratio,-30,30));policy.append(-torch.minimum(ratio*adv[i],torch.clamp(ratio,1-settings['clip'],1+settings['clip'])*adv[i]));value.append(.5*(v-returns[i])**2);ent.append(std+.5*math.log(2*math.pi*math.e))
    pl=torch.stack(policy).mean();vl=torch.stack(value).mean();es=torch.stack(ent).sum(dim=1).mean();loss=pl+vl-settings['entropy']*es
    for opt in optim:opt.zero_grad()
    loss.backward()
    for p,opt in zip(params,optim):
     norm=torch.linalg.vector_norm(p.grad)
     if norm>1:p.grad.div_(norm)
     opt.step()
    with torch.no_grad():std.clamp_(-4,1)
    losses.extend([float(x.detach()) for x in policy]);vlosses.extend([float(x.detach()) for x in value]);entropy.extend([float(x.detach().mean()) for x in ent])
  updates.append({'policyLoss':sum(losses)/24,'valueLoss':sum(vlosses)/24,'entropy':sum(entropy)/24,'maxAbsLogRatio':maximum,'clamped':clamped})
 result={'edge':case['edge'],'consistent':case['consistent'],'actor':actor.detach().tolist(),'critic':critic.detach().tolist(),'logStd':std.detach().tolist(),'optimizers':[{'t':int(opt.state[p]['step']),'m':opt.state[p]['exp_avg'].tolist(),'v':opt.state[p]['exp_avg_sq'].tolist()} for p,opt in zip(params,optim)],'advantages':advantages,'returns':returns,'random':random,'updates':updates,'input':{'before':s,'rows':rows}};results.append(result)
normalizer_errors=[];normalizer_cases=[]
for t,row in enumerate(raw['observations']):
 values=tensor([r['raw'] for r in raw['observations'][:t+1]]);out=((values[-1]-values.mean(dim=0))/torch.sqrt(values.var(dim=0,unbiased=False)+1e-6)).clamp(-10,10);normalizer_errors.append(float(torch.max(torch.abs(out-tensor(row['output'])))));normalizer_cases.append({'raw':row['raw'],'expected':out.tolist()})
report={'scope':'CPU Torch float64 autograd/Adam for defined independent JS PPO; not rsl_rl equivalence or learning performance','torch':torch.__version__,'device':'cpu','normalizerMaxAbsError':max(normalizer_errors),'cases':results,'normalizerCases':normalizer_cases};path=ROOT/'tests/fixtures/microduck-ppo-autograd-reference.json';path.write_text(json.dumps(report,indent=2)+'\n')
comparisons=[]
for reference,case in zip(results,raw['cases']):
 comparisons.append({'edge':case['edge'],'corrected':case['consistent'],'actorMaxAbsError':max(abs(a-b) for a,b in zip(reference['actor'],case['after']['actor'])),'logStdMaxAbsError':max(abs(a-b) for a,b in zip(reference['logStd'],case['after']['logStd']))})
evidence=ROOT/'docs/microduck/evidence/phase-16';evidence.mkdir(parents=True,exist_ok=True)
(evidence/'math-audit.json').write_text(json.dumps({'scope':report['scope'],'torch':report['torch'],'device':'cpu','normalizerMaxAbsError':report['normalizerMaxAbsError'],'cases':comparisons},indent=2)+'\n')
for ref,case in zip(results,raw['cases']):print('edge',case['edge'],'consistent',case['consistent'],'actor max error',max(abs(a-b) for a,b in zip(ref['actor'],case['after']['actor'])),'std max error',max(abs(a-b) for a,b in zip(ref['logStd'],case['after']['logStd'])))
print('normalizer max abs error',max(normalizer_errors))
