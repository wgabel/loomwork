/** Shared readable status terminology for work presentation, not domain validation. */
export const workStatusNames=Object.freeze({'todo':'To do','in-progress':'In progress','done':'Done'});
export function workStatusText(status,blocked=false){
  return (workStatusNames[status]??'')+(blocked&&status!=='done'?' · Blocked':'');
}
