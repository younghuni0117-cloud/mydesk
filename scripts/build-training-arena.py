"""Run upstream Isaac Lab height generators unchanged, in legged_gym's layout."""
import ast, math, json
from pathlib import Path
from types import SimpleNamespace as C
import numpy as np
import scipy.interpolate as interpolate
root=Path(__file__).resolve().parent.parent
source=root/'assets/training-terrain/source'
ns=dict(np=np,math=math,interpolate=interpolate)
for file,names in [('hf_utils.py',{'to_discrete_units'}),('hf_terrains.py',{'random_uniform_terrain','pyramid_sloped_terrain','pyramid_stairs_terrain','discrete_obstacles_terrain','_terrain_origin'})]:
 tree=ast.parse((source/file).read_text());nodes=[ast.ImportFrom(module='__future__',names=[ast.alias(name='annotations')],level=0)]
 for node in tree.body:
  if isinstance(node,ast.FunctionDef) and node.name in names:node.decorator_list=[];nodes.append(node)
 exec(compile(ast.fix_missing_locations(ast.Module(body=nodes,type_ignores=[])),file,'exec'),ns)
np.random.seed(20261203)
heights=np.zeros((800,1600),dtype=np.int16)
for row in range(10):
 for col in range(20):
  d=row/10;choice=col/20+.001
  cfg=C(size=(8.,8.),horizontal_scale=.1,vertical_scale=.005,platform_width=3.,slope_range=(0,.4),inverted=choice<.05,step_height_range=(.05,.23),step_width=.31,obstacle_height_range=(.05,.25),obstacle_width_range=(1.,2.),num_obstacles=20,obstacle_height_mode='choice',downsampled_scale=.2,noise_range=(-.05,.05),noise_step=.005)
  if choice<.2:
   h,_=ns['pyramid_sloped_terrain'](d,cfg)
   if choice>=.1:h=h+ns['random_uniform_terrain'](d,cfg)[0]
  elif choice<.8:
   cfg.inverted=choice<.55;h,_=ns['pyramid_stairs_terrain'](d,cfg)
  else:h,_=ns['discrete_obstacles_terrain'](d,cfg)
  heights[row*80:(row+1)*80,col*80:(col+1)*80]=h
# Retain only three independent districts; no full-arena data is shipped.
encoded={}
for kind,col in [('gymStairs',9),('gymSlope',1),('gymObstacles',17)]:
 flat=heights[80:160,col*80:(col+1)*80].ravel();changes=np.r_[0,np.where(flat[1:]!=flat[:-1])[0]+1,len(flat)];runs=[]
 for a,b in zip(changes[:-1],changes[1:]):runs.extend([int(flat[a]),int(b-a)])
 encoded[kind]=runs
(root/'assets/training-terrain/arena.mjs').write_text('// Three standalone native districts; see PROVENANCE.md. No full arena.\nconst runs='+json.dumps(encoded,separators=(',',':'))+';\nexport const ARENA_HEIGHTS=Object.fromEntries(Object.entries(runs).map(([kind,r])=>{const h=new Int16Array(80*80);let cursor=0;for(let i=0;i<r.length;i+=2){h.fill(r[i],cursor,cursor+r[i+1]);cursor+=r[i+1];}return[kind,h];}));\n')
print('retained districts',len(encoded),'samples',3*80*80)
