// Apache-2.0. Port of BAM voltage/current limiting and m6 friction mathematics.
// BAM copyright 2025 Marc Duclusaud & Grégoire Passault.
// Adapted for one Microduck environment; see docs/microduck/third-party/NOTICE.md.
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
export function bamM6Step(parameters,input){
 const {joints,p,kp,error_gain,max_pwm,vin_min}=parameters,n=joints.length;
 if(n!==15)throw Error('Expected the verified 15-joint Microduck interface');
 for(const key of ['target','position','velocity','previous_motor_torque','previous_actuator_torque','external_torque']){
  if(input[key]?.length!==n||!Array.from(input[key]).every(Number.isFinite))throw Error('Invalid BAM input: '+key);
 }
 for(const value of [input.vin,input.drop_gain,input.kp_scale,input.kd_scale,input.friction_scale])if(!Number.isFinite(value))throw Error('Non-finite BAM configuration');
 const load=input.previous_motor_torque.reduce((s,x)=>s+Math.abs(x),0),vin=Math.max(vin_min,input.vin-input.drop_gain*load);
 const control=[],motor_torque=[],frictionloss=[],damping=[],duty=[];
 for(let j=0;j<n;j++){
  const kt=p.kt[j],R=p.R[j],velocity=input.velocity[j],scaledVelocity=velocity*input.kd_scale;
  if(!(R>0&&vin>0&&p.dtheta_stribeck[j]>0&&p.alpha[j]>0&&p.current_limit[j]>=0))throw Error('Invalid BAM parameters');
  let command=(input.target[j]-input.position[j])*kp*input.kp_scale*error_gain;
  const emf=kt*scaledVelocity,span=Math.sqrt(emf*emf+4*vin*R*p.current_limit[j]);
  command=clamp(command,(emf-span)/(2*vin),(emf+span)/(2*vin));
  command=clamp(command,-max_pwm,max_pwm);
  duty.push(command);const voltage=vin*command;control.push(voltage);
  motor_torque.push(kt*voltage/R-kt*kt*scaledVelocity/R);
  const stribeck=Math.exp(-Math.pow(Math.abs(velocity)/p.dtheta_stribeck[j],p.alpha[j]));
  const previous=input.previous_actuator_torque[j],external=input.external_torque[j];
  let budget=p.friction_base[j]+stribeck*p.friction_stribeck[j];
  budget+=Math.abs(external*p.load_friction_external[j]-previous*p.load_friction_motor[j]);
  budget+=stribeck*Math.abs(external*p.load_friction_external_stribeck[j]-previous*p.load_friction_motor_stribeck[j]);
  budget+=stribeck*(Math.abs(previous)>Math.abs(external)
    ?p.load_friction_external_quad[j]*Math.abs(external)**2
    :p.load_friction_motor_quad[j]*Math.abs(previous)**2);
  frictionloss.push(budget*input.friction_scale);damping.push(p.friction_viscous[j]);
 }
 const result={vin,duty,control,motor_torque,frictionloss,damping};
 for(const key of ['duty','control','motor_torque','frictionloss','damping'])if(!result[key].every(Number.isFinite))throw Error('Non-finite BAM result');
 return result;
}
