// Apache-2.0 ports of selected mjlab/Microduck reward formulas.
// Upstream: Pollen Robotics (Microduck RL) and The MjLab Developers (mjlab 1.3.0).
// Function/source hashes and original parameters: assets/microduck-browser/reward-profile.json.
// Modified for JavaScript arrays and one plain Microduck; see docs/microduck/third-party/NOTICE.md.
// Plain 15-servo model only; no invented contact/backlash inputs.
export function stateRewards(parameters,state){
 const p=parameters,q=state.positions;
 if(q.length!==p.joint_names.length||!q.every(Number.isFinite)||!state.body_angular_velocity_world.every(Number.isFinite)||!state.angular_momentum.every(Number.isFinite))throw Error('Invalid reward state');
 const speed=Math.hypot(state.twist[0],state.twist[1])+Math.abs(state.twist[2]);
 const regime=speed<p.walking_threshold?'standing':speed<p.running_threshold?'walking':'running',variance=p.pose_variances[regime];
 let poseError=0;
 for(let k=0;k<p.pose_joint_indices.length;k++){const j=p.pose_joint_indices[k];poseError+=(q[j]-p.home[j])**2/variance[k];}
 let limitCost=0;
 for(const j of p.limit_joint_indices)limitCost+=Math.max(0,p.soft_limits[j][0]-q[j])+Math.max(0,q[j]-p.soft_limits[j][1]);
 const gaussian=(error,cfg)=>{const wide=Math.exp(-((error/cfg.std)**2));return cfg.fine_std===null?wide:(1-cfg.fine_weight)*wide+cfg.fine_weight*Math.exp(-((error/cfg.fine_std)**2));};
 const mouthError=q[p.mouth_joint_index]-p.home[p.mouth_joint_index]-state.mouth_command;
 let headReward=0;
 for(let k=0;k<p.head_joint_indices.length;k++){const j=p.head_joint_indices[k];headReward+=gaussian(q[j]-p.home[j]-state.head_command[k],p.terms.head_pose_tracking.parameters);}
 return{pose:Math.exp(-poseError/p.pose_joint_indices.length),body_ang_vel:state.body_angular_velocity_world[0]**2+state.body_angular_velocity_world[1]**2,dof_pos_limits:limitCost,mouth_tracking:gaussian(mouthError,p.terms.mouth_tracking.parameters),head_pose_tracking:headReward/p.head_joint_indices.length,angular_momentum:state.angular_momentum.reduce((sum,x)=>sum+x*x,0)};
}
