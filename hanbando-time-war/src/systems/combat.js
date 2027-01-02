import {byId} from '../core/data.js';
import {characterStats,weaponStats} from './progression.js';
const W=1200,H=675,GROUND=548,PLAYER_X=228;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export class Combat{
 constructor(data,save,mission,events={}){this.data=data;this.save=save;this.mission=mission;this.events=events;this.player=characterStats(save);this.hp=this.player.maxHp;this.distance=0;this.time=0;this.enemies=[];this.projectiles=[];this.particles=[];this.pending=mission.waves.flatMap(w=>w.enemies.map(e=>({at:w.at+e.delay,id:e.enemyId}))).sort((a,b)=>a.at-b.at);this.kills=0;this.earned=0;this.combo=0;this.comboTimer=0;this.cooldown=.5;this.aim={x:780,y:410,manual:false};this.finished=false;this.boss=null;this.shake=0;this.invuln=0;this.nextDistanceReward=400;this.bossPhase=0}
 get weapon(){return weaponStats(byId(this.data.weapons,this.save.selectedWeapon)||this.data.weapons[0],this.save)}
 setAim(x,y){this.aim={x:clamp(x,PLAYER_X+30,W),y:clamp(y,95,GROUND),manual:true}}
 award(amount,label=''){const adjusted=Math.round(amount*this.player.reward);this.save.points+=adjusted;this.earned+=adjusted;this.events.award?.(adjusted,label)}
 spawn(id){const def=byId(this.data.enemies,id);if(!def)return;const enemy={...def,x:1240+Math.random()*70,y:GROUND,hp:def.hp,maxHp:def.hp,attackClock:Math.random()*.4,chargeClock:0,flash:0,dead:false,vx:0,anim:0,phase:0};this.enemies.push(enemy);if(def.boss){this.boss=enemy;this.events.boss?.(enemy)}}
 fire(){const weapon=this.weapon;const sx=PLAYER_X+28,sy=GROUND-84;let target=this.aim;
 if(!target.manual&&this.enemies.length){const nearest=this.enemies.filter(e=>!e.dead&&e.x>PLAYER_X).sort((a,b)=>a.x-b.x)[0];if(nearest)target={x:nearest.x-20,y:GROUND-nearest.size*.9}}
 if(target.manual&&this.save.settings.aimAssist){const nearby=this.enemies.filter(e=>!e.dead&&e.x>PLAYER_X).map(e=>({e,d:Math.hypot(e.x-target.x,GROUND-e.size*.9-target.y)})).sort((a,b)=>a.d-b.d)[0];if(nearby&&nearby.d<85)target={x:nearby.e.x,y:GROUND-nearby.e.size*.9}}
 let dx=target.x-sx,dy=target.y-sy;const travel=clamp(dx/weapon.speed,.1,1.4);dy-=weapon.gravity*travel*travel*.5;const len=Math.hypot(dx,dy)||1;const vx=weapon.speed*dx/len,vy=weapon.speed*dy/len;
 this.projectiles.push({x:sx,y:sy,vx,vy,gravity:weapon.gravity,damage:weapon.damage,pierce:weapon.pierce,crit:weapon.crit,r:weapon.size,weaponId:weapon.id,color:weapon.color,hit:new Set(),life:2.5});this.events.fire?.(weapon)}
 damagePlayer(amount){if(this.invuln>0||this.finished)return;if(Math.random()<this.player.evasion){this.events.dodge?.();return}const damage=Math.max(1,Math.round(amount-this.player.armor));this.hp=Math.max(0,this.hp-damage);this.invuln=.38;this.shake=8;this.combo=0;this.events.playerHit?.(damage);if(this.hp<=0)this.end(false)}
 hitEnemy(enemy,projectile){if(enemy.dead||projectile.hit.has(enemy))return;projectile.hit.add(enemy);const headY=GROUND-enemy.size*1.45;const weak=Math.abs(projectile.y-headY)<enemy.size*.33;const crit=Math.random()<projectile.crit;const damage=Math.max(1,Math.round(projectile.damage*(weak?1.5:1)*(crit?1.75:1)-enemy.defense));enemy.hp-=damage;enemy.flash=.13;enemy.vx=enemy.boss?15:42;this.shake=weak||crit?3:this.shake;this.particles.push({x:projectile.x,y:projectile.y,life:.35,max:.35,color:weak?'#f7dd9f':'#d8ded0',r:weak?28:16});this.events.hit?.({damage,weak,crit,enemy});if(weak)this.award(3,'약점');if(enemy.hp<=0){enemy.dead=true;this.kills++;this.combo++;this.comboTimer=3.3;this.award(enemy.reward+Math.min(20,this.combo*2),enemy.boss?'보스 처치':'처치');this.events.kill?.(enemy,this.combo)}projectile.pierce--;if(projectile.pierce<0)projectile.life=0}
 update(dt){if(this.finished)return;dt=Math.min(dt,.05);this.time+=dt;this.distance=Math.min(this.mission.distance,this.distance+83*this.player.pace*dt);this.cooldown-=dt;this.invuln=Math.max(0,this.invuln-dt);this.shake=Math.max(0,this.shake-30*dt);this.comboTimer-=dt;if(this.comboTimer<=0)this.combo=0;
 while(this.distance>=this.nextDistanceReward){this.award(9,'진행');this.nextDistanceReward+=400}
 while(this.pending.length&&this.pending[0].at<=this.time)this.spawn(this.pending.shift().id);
 if(this.cooldown<=0){this.fire();this.cooldown+=this.weapon.interval}
 for(const e of this.enemies){if(e.dead){e.flash-=dt;continue}e.anim+=dt;e.flash=Math.max(0,e.flash-dt);e.attackClock-=dt;e.chargeClock-=dt;const gap=e.x-PLAYER_X;
 if(gap>e.range+12){let speed=e.speed;if(e.pattern==='charge'&&e.chargeClock<=0&&gap<500){e.chargeClock=3.7;e.phase=1}if(e.pattern==='pounce'&&e.chargeClock<=0&&gap<430){e.chargeClock=2.7;e.phase=1}if(e.pattern==='boss'&&e.chargeClock<=0&&gap<550){e.chargeClock=3.2;e.phase=e.phase===1?2:1;this.events.bossMove?.(e.phase)}if(e.chargeClock<2.7)e.phase=0;speed*=e.phase===1?2.05:e.phase===2?1.5:1;e.x-=speed*dt;e.x+=e.vx*dt;e.vx*=Math.pow(.02,dt)}else if(e.attackClock<=0){e.attackClock=e.interval;this.damagePlayer(e.damage*(e.boss&&e.phase===2?1.35:1));this.events.enemyAttack?.(e)}}
 for(const p of this.projectiles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.gravity*dt;p.life-=dt;if(p.y>GROUND||p.x>W+50)p.life=0;for(const e of this.enemies){if(e.dead||p.life<=0)continue;const cx=e.x,cy=GROUND-e.size*.83;if(Math.abs(p.x-cx)<e.size*.9+p.r&&Math.abs(p.y-cy)<e.size*.75+p.r)this.hitEnemy(e,p)}}
 for(const particle of this.particles)particle.life-=dt;this.particles=this.particles.filter(p=>p.life>0);this.projectiles=this.projectiles.filter(p=>p.life>0);this.enemies=this.enemies.filter(e=>!e.dead||e.flash>0);
 if(this.distance>=this.mission.distance&&this.pending.length===0&&this.enemies.every(e=>e.dead))this.end(true)}
 end(success){if(this.finished)return;this.finished=true;this.events.end?.(success,this)}
}
export const WORLD={W,H,GROUND,PLAYER_X};
