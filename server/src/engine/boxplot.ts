import { QueryError } from './sql.ts';

/** Exact R7 quantiles on value/frequency pairs; no sample expansion or sampling. */
export function boxSummary(pairs: { value: number; count: number }[]) {
  const sorted = pairs.slice().sort((a,b)=>a.value-b.value);
  const n = sorted.reduce((sum,p)=>sum+p.count,0);
  if (!sorted.every(p=>Number.isFinite(p.value) && Number.isSafeInteger(p.count) && p.count>0) || !Number.isSafeInteger(n) || n>10000)
    throw new QueryError('箱线图样本超限或频数无效，请缩小范围（最多10000个有效样本）');
  if (!n) return [null,null,null,null,null,0,0];
  const at = (index:number) => { let total=0; for(const p of sorted){total+=p.count;if(index<total)return p.value;}throw new QueryError('箱线图频数无效'); };
  const q=(p:number)=>{const rank=(n-1)*p,lo=Math.floor(rank),f=rank-lo;return f===0?at(lo):at(lo)*(1-f)+at(lo+1)*f;};
  const q1=q(.25),median=q(.5),q3=q(.75),iqr=q3-q1;
  if(![q1,median,q3,iqr].every(Number.isFinite))throw new QueryError('箱线图数值范围溢出，请缩小范围');
  const low=q1-1.5*iqr,high=q3+1.5*iqr;
  const inside=sorted.filter(p=>p.value>=low && p.value<=high);
  const outliers=sorted.filter(p=>p.value<low || p.value>high).reduce((sum,p)=>sum+p.count,0);
  return [inside[0]!.value,q1,median,q3,inside.at(-1)!.value,n,outliers];
}
