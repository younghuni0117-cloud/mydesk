import {dragDirection} from './model.mjs';
// Keep the gesture origin immutable. Only the drawing center is shifted at edges.
export class TouchController{
 constructor({radius=62,deadZone=12}={}){this.radius=radius;this.deadZone=deadZone;this.pointer=null;}
 start(id,x,y,width,height){if(this.pointer!==null)return false;this.pointer=id;this.origin={x,y};this.delta={x:0,y:0};this.direction=null;this.setBounds(width,height);return true;}
 setBounds(width,height){if(!this.origin)return;const r=Math.min(this.radius,Math.max(0,width/2-3),Math.max(0,height/2-3));this.drawRadius=r;this.center={x:Math.max(r+3,Math.min(width-r-3,this.origin.x)),y:Math.max(r+3,Math.min(height-r-3,this.origin.y))};}
 move(id,x,y){if(id!==this.pointer)return null;this.delta={x:x-this.origin.x,y:y-this.origin.y};this.direction=dragDirection(this.delta.x,this.delta.y,this.deadZone);return this.direction;}
 end(id){if(id!==this.pointer)return false;this.pointer=null;this.direction=null;return true;}
 clear(){this.pointer=null;this.direction=null;}
}
export const BEST_KEY='mydesk.snake.best.v1';
export function readBest(storage){try{const n=Number(storage.getItem(BEST_KEY));return Number.isSafeInteger(n)&&n>=0?n:0;}catch{return 0;}}
export function writeBest(storage,score,previous=0){const best=Math.max(previous,score,readBest(storage));try{storage.setItem(BEST_KEY,String(best));return{best,saved:true};}catch{return{best,saved:false};}}
