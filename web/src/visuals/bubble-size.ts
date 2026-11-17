/** Area proportional to positive measure, except explicit small-point visibility floor. */
export function bubbleDiameter(value:unknown, maximum:number, min:unknown=4, max:unknown=80, fitMaximum=Infinity):number {
  if(typeof value!=='number' || !Number.isFinite(value) || value<=0 || !Number.isFinite(maximum) || maximum<=0) return 0;
  const lower=typeof min==='number' && Number.isFinite(min) ? Math.max(2,Math.min(24,min)) : 4;
  const configured=typeof max==='number' && Number.isFinite(max) ? Math.max(24,Math.min(120,max)) : 80;
  const upper=Math.min(configured,Number.isFinite(fitMaximum) ? Math.max(1,fitMaximum) : configured);
  return Math.max(Math.min(lower,upper),upper*Math.sqrt(Math.min(1,value/maximum)));
}

/** Reserve full hover radius plus stroke on every edge; shrink symbols before tiny plots collapse. */
export function bubbleRoom(w:number,h:number,space:{left:number;right:number;top:number;bottom:number},max:unknown) {
  const free=Math.min(w-space.left-space.right-20-64,h-space.top-space.bottom-18-48);
  if(!Number.isFinite(free) || free<=16) return null;
  const configured=typeof max==='number' && Number.isFinite(max) ? Math.max(24,Math.min(120,max)) : 80;
  const maxDiameter=Math.min(configured,free/2/1.15);
  return {maxDiameter,margin:maxDiameter*1.15/2+3};
}
