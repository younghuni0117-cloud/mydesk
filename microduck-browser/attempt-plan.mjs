import{attemptHistory}from'./chart-history.mjs';
export const DEFAULT_ATTEMPTS=1000;
export function attemptGoal(value){if(!Number.isSafeInteger(value)||value<1||value>10000000)throw Error('목표 학습 시도는 1~10,000,000회 정수로 입력하세요.');return value;}
export const completedAttempts=run=>attemptHistory(run).rows.at(-1)?.attempt??0;
export const goalForRun=run=>run?.trainingGoal?.totalAttempts??Math.min(10000000,Math.max(DEFAULT_ATTEMPTS,completedAttempts(run)+DEFAULT_ATTEMPTS));
