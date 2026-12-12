export const audioDefaults={music:true,musicVolume:32,effectsVolume:65};
const clampVolume=(value,fallback)=>Number.isFinite(value)?Math.max(0,Math.min(100,value)):fallback;
export function audioSettings(settings){
  return {
    music:settings.music!==false,
    sound:settings.sound!==false,
    musicVolume:clampVolume(settings.musicVolume,audioDefaults.musicVolume),
    effectsVolume:clampVolume(settings.effectsVolume,audioDefaults.effectsVolume),
  };
}

const themes = [
  {root:50,beat:.34,melody:[0,7,12,null,14,12,7,null,3,7,10,null,12,7,5,null]},
  {root:48,beat:.39,melody:[7,null,10,12,15,null,12,null,7,10,null,14,12,null,5,null]},
  {root:45,beat:.36,melody:[0,3,7,10,null,7,3,null,1,5,8,null,12,8,5,null]},
  {root:53,beat:.42,melody:[0,null,7,12,null,14,10,null,5,null,12,17,null,12,7,null]},
  {root:43,beat:.29,melody:[0,7,null,0,10,null,7,3,1,null,8,1,12,8,5,null]},
  {root:47,beat:.31,melody:[0,null,12,7,0,14,null,7,3,15,7,null,10,12,5,null]},
];
const bossTheme={root:42,beat:.25,melody:[0,12,7,null,1,13,8,null,3,15,10,7,1,8,5,null]};
const hz=note=>440*2**((note-69)/12);

export function createAudio(){
  let context, music, effects, resumePending, currentTheme, nextBeat=0, cursor=0, playing=false, volumes;
  function unlock(){
    try {
      if(!context){
        const Context=globalThis.AudioContext??globalThis.webkitAudioContext;
        if(!Context)return;
        context=new Context();
        music=context.createGain();
        effects=context.createGain();
        music.gain.value=0;
        music.connect(context.destination);
        effects.connect(context.destination);
      }
      if(context.state!=='running'&&context.state!=='closed'&&!resumePending){
        resumePending=context.resume().catch(()=>{}).finally(()=>{resumePending=null;});
      }
    } catch { /* Audio availability never prevents gameplay. */ }
  }
  function tone(bus,start,frequency,duration,level,shape='sine',rise=1){
    const oscillator=context.createOscillator();
    const envelope=context.createGain();
    oscillator.type=shape;
    oscillator.frequency.setValueAtTime(frequency,start);
    if(rise!==1)oscillator.frequency.exponentialRampToValueAtTime(frequency*rise,start+duration*.57);
    envelope.gain.setValueAtTime(.0001,start);
    envelope.gain.exponentialRampToValueAtTime(level,start+.02);
    envelope.gain.exponentialRampToValueAtTime(.0001,start+duration);
    oscillator.connect(envelope);
    envelope.connect(bus);
    oscillator.onended=()=>{oscillator.disconnect();envelope.disconnect();};
    oscillator.start(start);
    oscillator.stop(start+duration+.015);
  }
  function update(settings,stage=0,boss=false){
    if(!context||context.state==='closed')return;
    const options=audioSettings(settings);
    const now=context.currentTime;
    const theme=options.music&&options.musicVolume>0?(boss?bossTheme:themes[stage-1]):null;
    const musicVolume=theme&&stage>0?options.musicVolume/100:0;
    const effectVolume=options.sound?options.effectsVolume/100:0;
    if(!volumes||volumes[0]!==musicVolume||volumes[1]!==effectVolume){
      music.gain.setTargetAtTime(musicVolume,now,.026);
      effects.gain.setTargetAtTime(effectVolume,now,.015);
      volumes=[musicVolume,effectVolume];
    }
    if(!musicVolume||context.state!=='running'){playing=false;return;}
    if(theme!==currentTheme){currentTheme=theme;cursor=0;playing=false;}
    if(!playing||nextBeat<now){nextBeat=now+.025;playing=true;}
    while(nextBeat<now+.14){
      const index=cursor%theme.melody.length,m=theme.melody[index];
      if(m!=null)tone(music,nextBeat,hz(theme.root+m+12),theme.beat*.86,.052,'sine');
      if(index%4===0){
        const bass=theme.root-12+([0,0,5,7][Math.floor(index/4)]);
        tone(music,nextBeat,hz(bass),theme.beat*2.8,.072,'triangle');
        tone(music,nextBeat+.048,hz(bass+19),theme.beat*2,.035,'sine');
      }
      if(boss&&index%2===0)tone(music,nextBeat,hz(theme.root-17),.12,.075,'sine',.78);
      nextBeat+=theme.beat;cursor++;
    }
  }
  function cue(frequency,settings){
    if(!context||context.state!=='running')return;
    const options=audioSettings(settings);
    if(!options.sound||!options.effectsVolume)return;
    effects.gain.setTargetAtTime(options.effectsVolume/100,context.currentTime,.012);
    tone(effects,context.currentTime+.005,frequency,.20,.075,'sine',1.55);
  }
  function mute(){
    if(context&&context.state!=='closed'){
      music.gain.setTargetAtTime(0,context.currentTime,.014);
      effects.gain.setTargetAtTime(0,context.currentTime,.014);
    }
    playing=false;volumes=null;
  }
  function close(){
    mute();
    if(context&&context.state!=='closed')context.close().catch(()=>{});
  }
  return {unlock,update,cue,mute,close};
}
