// Official Microduck recipe values plus explicitly adapted single-environment CPU batching.
export const CPU_TRAINING=Object.freeze({initialStd:1,learningRate:.001,epochs:5,minibatch:64,rolloutSteps:256,totalSteps:1000000,maxSeconds:600,maxGoal:100000000,maxSessionSeconds:3600});
export function trainingGoal(totalSteps){if(!Number.isSafeInteger(totalSteps)||totalSteps<256||totalSteps>CPU_TRAINING.maxGoal)throw Error('목표 step은 256~100,000,000의 정수여야 합니다.');return totalSteps;}
export function remainingUpdates(totalSteps,steps,rollout=CPU_TRAINING.rolloutSteps){trainingGoal(totalSteps);if(!Number.isSafeInteger(steps)||steps<0||rollout!==256)throw Error('Invalid CPU training counters');return Math.max(0,Math.ceil((totalSteps-steps)/rollout));}
