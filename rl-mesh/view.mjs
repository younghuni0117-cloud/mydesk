import {mix} from './geometry.mjs';
import {quality} from './mesh.mjs';

export function previewPath(loops,w,h){
  const {x,y,spanX,spanY}=bounds(loops);
  const scale=Math.min((w-8)/spanX,(h-6)/spanY);
  return loops.map(loop=>loop.map(([u,v],i)=>(i?'L':'M')+(w/2+(u-x)*scale).toFixed(2)+' '+(h/2-(v-y)*scale).toFixed(2)).join(' ')+'Z').join(' ');
}
function bounds(loops){
  const points=loops.flat(),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  return {x:(minX+maxX)/2,y:(minY+maxY)/2,spanX:maxX-minX,spanY:maxY-minY,minX,maxX,minY,maxY};
}
const palette=['#ea6868','#e3b55b','#3fd1bd'];
const rgb=palette.map(color=>color.slice(1).match(/../g).map(v=>parseInt(v,16)));
function hue(t){
  const value=Math.max(0,Math.min(1,t)), index=value<.5?0:1, fraction=value*2-index;
  return 'rgb('+rgb[index].map((v,i)=>Math.round(v+(rgb[index+1][i]-v)*fraction)).join(',')+')';
}
const contours={
  jac:{title:'Scaled Jacobian',labels:'0　 ·　0.5　 ·　1',value:q=>hue(q.jac)},
  aspect:{title:'Aspect Ratio',labels:'≥5　 ·　 3　 ·　 1',value:q=>hue((5-q.aspect)/4)},
  angle:{title:'각도 품질 · 최악 각도 편차',labels:'90°　 ·　45°　 ·　0°',value:q=>hue(1-Math.max(90-q.minAngle,q.maxAngle-90)/90)}
};
export class Viewport {
  constructor(canvas,legend){
    this.canvas=canvas;this.legend=legend;this.mode='filled';
    this.camera={zoom:1,x:0,y:0};this.pointers=new Map();
    new ResizeObserver(()=>this.draw()).observe(canvas);
    canvas.addEventListener('wheel',e=>{e.preventDefault();this.zoom(e.deltaY<0?1.13:1/1.13,e.offsetX,e.offsetY);},{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      canvas.setPointerCapture(e.pointerId);this.pointers.set(e.pointerId,[e.offsetX,e.offsetY]);
    });
    canvas.addEventListener('pointermove',e=>{
      const previous=this.pointers.get(e.pointerId);
      if(!previous)return;
      const pos=[e.offsetX,e.offsetY], other=[...this.pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
      this.pointers.set(e.pointerId,pos);
      if(other){
        const oldDist=Math.hypot(previous[0]-other[0],previous[1]-other[1]);
        const newDist=Math.hypot(pos[0]-other[0],pos[1]-other[1]);
        if(oldDist>1&&newDist>1)this.zoom(newDist/oldDist,(other[0]+pos[0])/2,(other[1]+pos[1])/2);
      }else{this.camera.x+=pos[0]-previous[0];this.camera.y+=pos[1]-previous[1];this.draw();}
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>this.pointers.delete(e.pointerId));
  }
  setGeometry(loops,frame=null){
    this.loops=loops;this.dimensions=bounds(loops);this.setFrame(frame);this.fit();
  }
  setFrame(frame,animate=false){
    cancelAnimationFrame(this.animationId);
    this.frame=frame;this.interpolated=null;
    if(!frame?.motion||!animate||matchMedia('(prefers-reduced-motion: reduce)').matches){this.draw();return;}
    const {node,from,to}=frame.motion,start=performance.now();
    const advance=now=>{
      const t=Math.min(1,Math.max(0,(now-start)/68));
      this.interpolated=t<1?{node,position:mix(from,to,t)}:null;
      this.draw();
      if(t<1)this.animationId=requestAnimationFrame(advance);
    };
    advance(start);
  }
  setMode(mode){
    this.mode=mode;
    const info=contours[mode];
    this.legend.hidden=!info;
    if(info){
      const title=document.createTextNode(info.title),bar=document.createElement('b');
      bar.style.background='linear-gradient(90deg,'+palette.join(',')+')';
      this.legend.replaceChildren(title,bar,document.createTextNode(info.labels));
    }
    this.draw();
  }
  fit(){this.camera={zoom:1,x:0,y:0};this.draw();}
  zoom(factor,x=this.canvas.clientWidth/2,y=this.canvas.clientHeight/2){
    const {camera,canvas}=this, next=Math.max(.18,Math.min(20,camera.zoom*factor)), ratio=next/camera.zoom;
    camera.x=x-canvas.clientWidth/2-(x-canvas.clientWidth/2-camera.x)*ratio;
    camera.y=y-canvas.clientHeight/2-(y-canvas.clientHeight/2-camera.y)*ratio;
    camera.zoom=next;this.draw();
  }
  draw(){
    if(!this.loops)return;
    const {canvas,camera,mode,frame,dimensions}=this,w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const pixel=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*pixel)||canvas.height!==Math.round(h*pixel)){canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);}
    const ctx=canvas.getContext('2d');
    ctx.setTransform(pixel,0,0,pixel,0,0);ctx.fillStyle='#0e1725';ctx.fillRect(0,0,w,h);
    const s=Math.min(w*.77/dimensions.spanX,h*.72/dimensions.spanY)*camera.zoom;
    const px=p=>[w/2+camera.x+(p[0]-dimensions.x)*s,h/2+camera.y-(p[1]-dimensions.y)*s];
    const [ox,oy]=px([0,0]), gridUnit=10**Math.floor(Math.log10(28/s)), gap=gridUnit*s*(gridUnit*s<12?5:1);
    ctx.beginPath();ctx.strokeStyle='#1c2a3a';ctx.lineWidth=1;
    for(let x=((ox%gap)+gap)%gap;x<w;x+=gap){ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for(let y=((oy%gap)+gap)%gap;y<h;y+=gap){ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke();
    const trace=(points,close=true)=>{
      points.forEach((p,i)=>{const [x,y]=px(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
      if(close)ctx.closePath();
    };
    const cad=frame?.loops??this.loops;
    ctx.beginPath();for(const loop of cad)trace(loop);
    ctx.fillStyle='#213446';ctx.fill('evenodd');
    if(frame&&mode!=='cad'){
      const contour=contours[mode],latest=new Set(frame.latest);
      const point=id=>this.interpolated?.node===id?this.interpolated.position:frame.points[id];
      for(const [i,ids] of frame.quads.entries()){
        const points=ids.map(point),q=quality(points),active=latest.has(i);
        ctx.beginPath();trace(points);ctx.lineWidth=active&&!contour?1.4:.65;
        if(mode==='filled'||contour){
          ctx.fillStyle=contour?contour.value(q):active?'#6f5b37':q.bad?'#563744':'#164d55';
          ctx.fill();
        }
        ctx.strokeStyle=contour?'#172635':active?'#f0ce7c':q.bad?'#dc7880':'#60bcb9';
        ctx.stroke();
      }
      if(mode==='nodes'||mode==='front'||!frame.quads.length){
        const ids=new Set(mode==='nodes'?frame.quads.flat():[]);
        for(const id of frame.boundary)ids.add(id);
        const boundary=new Set(frame.boundary);
        for(const id of ids){
          const [x,y]=px(point(id));
          ctx.fillStyle=boundary.has(id)?'#c4d0dd':'#62cfc4';
          ctx.fillRect(x-1.3,y-1.3,2.6,2.6);
        }
      }
      if(mode==='front'){
        ctx.lineWidth=1.6;ctx.strokeStyle='#83baf6';ctx.beginPath();
        for(const edge of frame.front)trace(edge.map(id=>frame.points[id]),false);
        ctx.stroke();
        ctx.setLineDash([4,3]);ctx.strokeStyle='#f0ce7c';ctx.beginPath();
        for(const candidate of frame.candidate||[])trace(candidate);
        ctx.stroke();ctx.setLineDash([]);
      }
      if(frame.removed?.length){
        ctx.beginPath();ctx.setLineDash([4,3]);ctx.strokeStyle='#f8767f';ctx.lineWidth=1.8;
        for(const cell of frame.removed)trace(cell);
        ctx.stroke();ctx.setLineDash([]);
      }
      if(frame.reconnection){
        const {before,after}=frame.reconnection;
        ctx.setLineDash([5,4]);ctx.beginPath();ctx.strokeStyle='#f8767f';ctx.lineWidth=2;trace(before,false);ctx.stroke();
        ctx.setLineDash([]);ctx.beginPath();ctx.strokeStyle='#8af6d2';ctx.lineWidth=2.5;trace(after,false);ctx.stroke();
      }
      if(frame.motion){
        const [x0,y0]=px(frame.motion.from),[x,y]=px(frame.motion.to),angle=Math.atan2(y-y0,x-x0);
        ctx.strokeStyle='#ffe28c';ctx.lineWidth=2;ctx.beginPath();
        ctx.moveTo(x0,y0);ctx.lineTo(x,y);
        for(const d of [-.6,.6]){ctx.moveTo(x,y);ctx.lineTo(x-7*Math.cos(angle+d),y-7*Math.sin(angle+d));}
        ctx.stroke();
        ctx.beginPath();ctx.arc(x0,y0,2.5,0,Math.PI*2);ctx.stroke();
      }
      if(frame.highlight&&!contour){
        const [x,y]=px(frame.motion?point(frame.motion.node):frame.highlight);ctx.fillStyle='#ffd575';ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();
      }
    }
    if(frame?.cut){
      ctx.beginPath();trace(frame.cut,false);ctx.setLineDash([5,4]);ctx.strokeStyle='#bf9bff';ctx.lineWidth=1.5;ctx.stroke();ctx.setLineDash([]);
    }
    ctx.beginPath();for(const loop of cad)trace(loop);
    ctx.lineWidth=1.45;ctx.strokeStyle='#bfccdb';ctx.stroke();
    const [left,top]=px([dimensions.minX,dimensions.maxY]);
    ctx.font='10px ui-monospace,monospace';ctx.fillStyle='#a5b9ce';
    if(left>=0&&top>16)ctx.fillText(dimensions.spanX.toFixed(1)+' × '+dimensions.spanY.toFixed(1),left,top-10);
    ctx.beginPath();ctx.strokeStyle='#78a6b9';ctx.lineWidth=1;
    ctx.moveTo(17,h-16);ctx.lineTo(38,h-16);ctx.moveTo(17,h-16);ctx.lineTo(17,h-37);ctx.stroke();
    if(!contours[mode]){ctx.fillText('X',41,h-13);ctx.fillText('Y',14,h-42);}
  }
}
export function chart(canvas,history,getValue,fixedRange){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const ratio=Math.min(2,window.devicePixelRatio||1);
  canvas.width=w*ratio;canvas.height=h*ratio;
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  const values=history.map(getValue),range=fixedRange??[Math.min(...values),Math.max(...values)];
  const left=34,right=w-7,top=8,bottom=h-15;
  const color=getComputedStyle(canvas).getPropertyValue('--muted');
  ctx.font='9px ui-monospace,monospace';ctx.fillStyle=color;ctx.strokeStyle=color;ctx.globalAlpha=.6;
  ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.lineTo(right,bottom);ctx.stroke();ctx.globalAlpha=1;
  if(!values.length){ctx.fillText('학습 이력 없음',left+7,top+15);return;}
  const span=range[1]-range[0]||1;
  ctx.fillText(range[1].toFixed(2),2,top+3);ctx.fillText(range[0].toFixed(2),2,bottom+2);
  ctx.fillText(String(history[0].index),left,bottom+11);
  ctx.textAlign='right';ctx.fillText(String(history.at(-1).index),right,bottom+11);
  ctx.beginPath();ctx.strokeStyle='#0c9e8d';ctx.lineWidth=1.6;
  const coordinates=values.map((value,i)=>[left+(right-left)*i/Math.max(1,values.length-1),bottom-(bottom-top)*(value-range[0])/span]);
  coordinates.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.stroke();if(coordinates.length===1){ctx.beginPath();ctx.arc(...coordinates[0],2,0,Math.PI*2);ctx.fill();}
}
