export function crossing(from,to,profile) {
  const low=Math.min(from,to), high=Math.max(from,to);
  const hit=profile.bands.filter(b=>Math.max(low,b.low)<Math.min(high,b.high));
  const marks=[low,high,...hit.flatMap(b=>[Math.max(low,b.low),Math.min(high,b.high)])];
  const bounds=[...new Set(marks)].sort((a,b)=>a-b);
  const spans=[];
  for(let i=0;i<bounds.length-1;i++) {
    const a=bounds[i],b=bounds[i+1],center=(a+b)/2;
    const bands=hit.filter(band=>band.low<=center&&center<band.high);
    const load=profile.weight+bands.reduce((sum,band)=>sum+band.drag,0);
    spans.push({low:a,high:b,load,bands:bands.map(band=>band.id)});
  }
  if(to<from) spans.reverse();
  return {spans,peak:Math.max(profile.weight,...spans.map(span=>span.load))};
}
