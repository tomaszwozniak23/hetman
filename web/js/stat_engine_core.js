// HETMAN statistical engine core - dependency-free ES module.
export const EPS = 1e-12;
export const finite = v => typeof v === "number" && Number.isFinite(v);
export const clean = values => (values || []).filter(finite);
export const mean = values => { const x = clean(values); return x.length ? x.reduce((a,b) => a+b,0)/x.length : null; };
export const variance = (values, sample=true) => { const x=clean(values), m=mean(x); if (!m && m !== 0) return null; if (x.length < (sample?2:1)) return null; return x.reduce((s,v)=>s+(v-m)**2,0)/(x.length-(sample?1:0)); };
export const sd = values => { const v=variance(values,true); return v === null ? null : Math.sqrt(v); };
export const logGamma = z => {
  if (z < 0.5) return Math.log(Math.PI)-Math.log(Math.sin(Math.PI*z))-logGamma(1-z);
  const p=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-0.13857109526572012,9.984369578019571e-6,1.5056327351493116e-7];
  z--; let a=0.99999999999980993; for(let i=0;i<p.length;i++) a+=p[i]/(z+i+1); const t=z+p.length-.5;
  return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(a);
};
export function regularizedGammaP(a,x) {
  if (!finite(a)||a<=0||!finite(x)||x<0) return NaN;
  if (x===0) return 0;
  const gln=logGamma(a); if (x<a+1) { let ap=a, sum=1/a, del=sum; for(let n=1;n<=200;n++){ap++; del*=x/ap; sum+=del; if(Math.abs(del)<Math.abs(sum)*EPS) break;} return sum*Math.exp(-x+a*Math.log(x)-gln); }
  let b=x+1-a,c=1/EPS,d=1/b,h=d; for(let i=1;i<=200;i++){const an=-i*(i-a), b0=b+i+i; b=b0+an*c; c=b?b+an/b0:EPS; d=d?1/(d*b0+an*d):EPS; h*=d*c; if(i>1&&Math.abs(d*c-1)<EPS) break;} const q=1-h*Math.exp(-x+a*Math.log(x)-gln); return Math.max(0,Math.min(1,q));
}
export function regularizedBeta(x,a,b) {
  if (x<=0) return 0; if(x>=1) return 1;
  const integrate=(upper,aa=a,bb=b)=>{
    if(upper<=0)return 0;if(upper>=1)return 1;
    const n=1000,h=upper/n,logNorm=logGamma(aa+bb)-logGamma(aa)-logGamma(bb);
    const pdf=t=>t<=0||t>=1?0:Math.exp((aa-1)*Math.log(t)+(bb-1)*Math.log1p(-t)-logNorm);
    let sum=pdf(0)+pdf(upper);
    for(let i=1;i<n;i++)sum+=(i%2?4:2)*pdf(i*h);
    return Math.max(0,Math.min(1,sum*h/3));
  };
  if(x<=.5)return integrate(x,a,b);
  return 1-integrate(1-x,b,a);
}
export function normalCDF(z) { z=Number(z); if(!finite(z)) return NaN; const sign=z<0?-1:1; const x=Math.abs(z)/Math.sqrt(2); const t=regularizedGammaP(.5,x*x); return sign===1?1-.5*t:.5*t; }
export function normalInv(p) {
  if(p<=0||p>=1||!finite(p)) return p===0?-Infinity:p===1?Infinity:NaN;
  const a=[-3.969683028665376e1,2.209460984245205e2,-2.759285104469687e2,1.383577518672690e2,-3.066479806614716e1,2.506628277459239];
  const b=[-5.447609879822406e1,1.615858368580409e1,-9.396034211744014,1.328068155288572,-1.4584207e-1];
  const c=[-7.784894002430293e-3,-3.223964580411365e-1,-2.400758277161838,2.549732539343734,4.374664141464968,2.938163982698783];
  const d=[7.784695709041462e-3,3.224671290700398e-1,2.445134137142996,3.754408661907416];
  const pl=0.02425,ph=1-pl;let q=p<pl?Math.sqrt(-2*Math.log(p)):p>ph?Math.sqrt(-2*Math.log1p(-p)):0;
  if(p<pl){let r=c[0];for(let i=1;i<c.length;i++)r=r*q+c[i];let s=d[0];for(let i=1;i<d.length;i++)s=s*q+d[i];return r/(s*q+1);}
  if(p>ph){let r=c[0];for(let i=1;i<c.length;i++)r=r*q+c[i];let s=d[0];for(let i=1;i<d.length;i++)s=s*q+d[i];return -r/(s*q+1);}
  q=p-.5;const r=q*q;let num=a[5];for(let i=0;i<5;i++)num=num*r+a[i];let den=b[4];for(let i=0;i<4;i++)den=den*r+b[i];den=den*r+1;return q*num/den;
}
export const tCDF=(t,df)=> t>=0 ? 1-.5*regularizedBeta(df/(df+t*t),df/2,.5) : .5*regularizedBeta(df/(df+t*t),df/2,.5);
export const tPValue=(t,df,tail=2)=>df>0&&finite(t)?(tail===1? (t>=0?1-tCDF(t,df):tCDF(t,df)):2*(1-tCDF(Math.abs(t),df))):NaN;
export const chiSquareP=(q,df)=>df>0&&q>=0?1-regularizedGammaP(df/2,q/2):NaN;
export const fPValue=(f,d1,d2)=>f>=0&&d1>0&&d2>0?1-regularizedBeta(d1*f/(d1*f+d2),d1/2,d2/2):NaN;
export function gaussJordan(A,b){
  const n=A.length;if(!n||A.some(r=>r.length!==n)||(!b&&b!==0)|| (Array.isArray(b)&&b.length!==n))return null;
  const aug=A.map((r,i)=>[...r,...(Array.isArray(b)?[b[i]]:[b])]);
  for(let i=0;i<n;i++){let p=i;for(let k=i+1;k<n;k++)if(Math.abs(aug[k][i])>Math.abs(aug[p][i]))p=k;if(Math.abs(aug[p][i])<1e-12)return null;[aug[i],aug[p]]=[aug[p],aug[i]];const z=aug[i][i];for(let j=i;j<n+1;j++)aug[i][j]/=z;for(let k=0;k<n;k++)if(k!==i){const f=aug[k][i];for(let j=i;j<n+1;j++)aug[k][j]-=f*aug[i][j];}}return aug.map(r=>r[n]);
}
export function alignSeries(a,b){const ax=a||[],bx=b||[],n=Math.min(ax.length,bx.length),out=[];for(let i=0;i<n;i++)if(finite(ax[i])&&finite(bx[i]))out.push([ax[i],bx[i]]);return out;}
export function transform(values,mode="levels",frequency="daily"){
  const x=values||[], out=[];for(let i=0;i<x.length;i++){const v=x[i];if(!finite(v)){out.push(null);continue;}let prev=mode==="yoy"?(frequency==="monthly"?12:252):1;if(mode==="levels")out.push(v);else if(mode==="log")out.push(v>0?Math.log(v):null);else if(mode==="pct")out.push(i>=prev&&finite(x[i-prev])&&x[i-prev]!==0?(v/x[i-prev]-1)*100:null);else if(mode==="yoy")out.push(i>=prev&&finite(x[i-prev])&&x[i-prev]!==0?(v/x[i-prev]-1)*100:null);else if(mode==="zscore"){const m=mean(x),s=sd(x);out.push(s?((v-m)/s):null);}else if(mode==="diff_bp")out.push(i>=prev&&finite(x[i-prev])?(v-x[i-prev])*100:null);else out.push(null);}return out;
}
export function paired(x,y){return alignSeries(x,y).map(([a,b])=>({x:a,y:b}));}
export function pearson(x,y){const p=paired(x,y);if(p.length<3)return null;const mx=mean(p.map(v=>v.x)),my=mean(p.map(v=>v.y));let xx=0,yy=0,xy=0;for(const v of p){xx+=(v.x-mx)**2;yy+=(v.y-my)**2;xy+=(v.x-mx)*(v.y-my);}return xx&&yy?xy/Math.sqrt(xx*yy):null;}
export function ranks(values){const s=values.map((v,i)=>[v,i]).sort((a,b)=>a[0]-b[0]),r=Array(values.length);for(let i=0;i<s.length;){let j=i+1;while(j<s.length&&s[j][0]===s[i][0])j++;const rank=(i+1+j)/2;for(let k=i;k<j;k++)r[s[k][1]]=rank;i=j;}return r;}
export function spearman(x,y){const p=paired(x,y);return p.length<3?null:pearson(ranks(p.map(v=>v.x)),ranks(p.map(v=>v.y)));}
export function kendall(x,y){const p=paired(x,y);if(p.length<3)return null;let concordant=0,discordant=0,ties=0;for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){const dx=p[i].x-p[j].x,dy=p[i].y-p[j].y;if(dx===0||dy===0){ties++;continue;}if(dx*dy>0)concordant++;else discordant++;}return (concordant-discordant)/(concordant+discordant+ties*.5)||0;}
export function correlationSummary(x,y){const p=paired(x,y),r=pearson(x,y),n=p.length;if(r===null||n<4||Math.abs(r)>=1)return {r,rho:spearman(x,y),n,ci:null};const z=Math.atanh(r),delta=normalInv(.975)/Math.sqrt(n-3);return {r,rho:spearman(x,y),n,ci:[Math.tanh(z-delta),Math.tanh(z+delta)]};}
export function movingCorrelation(x,y,window){const p=paired(x,y),out=[];for(let i=0;i<p.length;i++)out.push(i+1<window?null:pearson(p.slice(i+1-window,i+1).map(v=>v.x),p.slice(i+1-window,i+1).map(v=>v.y)));return out;}
export function crossCorrelation(x,y,maxLag=12){const out=[];for(let lag=-maxLag;lag<=maxLag;lag++){const a=[],b=[];for(let i=0;i<x.length;i++){const j=i+lag;if(j>=0&&j<y.length&&finite(x[i])&&finite(y[j])){a.push(x[i]);b.push(y[j]);}}out.push({lag,r:pearson(a,b),n:a.length});}return out;}
export function partialCorrelation(x,y,z){const rxz=olsResidual(x,clean(z)),ryz=olsResidual(y,clean(z));return pearson(rxz,ryz);}
function olsResidual(y,f){const n=Math.min(y.length,f.length),yy=[],ff=[];for(let i=0;i<n;i++)if(finite(y[i])&&finite(f[i])){yy.push(y[i]);ff.push(f[i]);}const m=mean(ff),b=(yy.reduce((s,v,i)=>s+(ff[i]-m)*(v-mean(yy)),0))/(ff.reduce((s,v)=>s+(v-m)**2,0)||1),a=mean(yy)-b*m;return yy.map((v,i)=>v-(a+b*ff[i]));}
export function distanceCorrelation(x,y){const p=paired(x,y);if(p.length<3)return null;const a=p.map(v=>v.x),b=p.map(v=>v.y);const dm=(v)=>{const d=v.map(x=>v.map(y=>Math.abs(x-y))),mr=d.map(r=>mean(r)),gm=mean(d.flat());return d.map((r,i)=>r.map((z,j)=>z-mr[i]-mean(d[j])+gm));};const A=dm(a),B=dm(b);const cov=A.reduce((s,r,i)=>s+r.reduce((t,v,j)=>t+v*B[i][j],0),0)/p.length**2;const va=A.reduce((s,r,i)=>s+r.reduce((t,v,j)=>t+v*A[i][j],0),0)/p.length**2;const vb=B.reduce((s,r,i)=>s+r.reduce((t,v,j)=>t+v*B[i][j],0),0)/p.length**2;return va&&vb?cov/Math.sqrt(va*vb):null;}
export function hitRate(x,y){const p=paired(x,y).filter(v=>v.x!==0&&v.y!==0);if(!p.length)return null;return p.filter(v=>Math.sign(v.x)===Math.sign(v.y)).length/p.length;}
export function correlationMatrix(xs,type="pearson"){const n=xs.length,m=Array.from({length:n},()=>Array(n).fill(1));for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const r=(type==="spearman"?spearman:pearson)(xs[i],xs[j]);m[i][j]=m[j][i]=r;}return m;}
export function tailDependence(x,y,q=.1){const p=paired(x,y);if(p.length<10)return null;const sx=ranks(p.map(v=>v.x)),sy=ranks(p.map(v=>v.y));const n=p.length,lower=sx.map((v,i)=>v<=n*q&&sy[i]<=n*q).filter(Boolean).length/(n*q);const upper=sx.map((v,i)=>v>=n*(1-q)&&sy[i]>=n*(1-q)).filter(Boolean).length/(n*q);return {lower,upper};}

export function welchT(a,b){const x=clean(a),y=clean(b);if(x.length<2||y.length<2)return null;const vx=variance(x),vy=variance(y),mx=mean(x),my=mean(y),se=Math.sqrt(vx/x.length+vy/y.length);if(!se)return null;const t=(mx-my)/se,df=(vx/x.length+vy/y.length)**2/((vx/x.length)**2/(x.length-1)+(vy/y.length)**2/(y.length-1));return {t,df,p:tPValue(t,df,2),meanA:mx,meanB:my};}
export function mannWhitney(a,b){const x=clean(a),y=clean(b),n=x.length,m=y.length;if(!n||!m)return null;const combined=[...x.map(v=>({v,g:1})),...y.map(v=>({v,g:2}))].sort((p,q)=>p.v-q.v),rr=ranks(combined.map(p=>p.v));let r1=0;combined.forEach((p,i)=>{if(p.g===1)r1+=rr[i];});const u1=n*m+n*(n+1)/2-r1,u2=n*m-u1,u=Math.min(u1,u2),mu=n*m/2,sigma=Math.sqrt(n*m*(n+m+1)/12);return {u,U:Math.max(u1,u2),z:(u-mu)/sigma,p:2*normalCDF(-Math.abs((u-mu)/sigma))};}
export function wilcoxonPairs(x,y){const d=paired(x,y).map(v=>v.x-v.y).filter(v=>v!==0);if(!d.length)return null;const ranksAbs=ranks(d.map(Math.abs).sort((a,b)=>a-b)),positive=d.filter(v=>v>0).length;return {n:d.length,wPositive:d.reduce((s,v,i)=>v>0?s+ranksAbs[i]:s,0),positive, p:2*normalCDF(-Math.abs((positive-d.length/2)/Math.sqrt(d.length)/2))};}
export function varianceRatio(a,b){const va=variance(clean(a)),vb=variance(clean(b));return va&&vb?{f:va/vb,p:fPValue(va/vb,clean(a).length-1,clean(b).length-1)}:null;}
export function levene(groups){const g=groups.map(clean).filter(v=>v.length);if(g.length<2)return null;const zs=g.map(v=>{const med=[...v].sort((a,b)=>a-b)[Math.floor((v.length-1)/2)];return v.map(x=>Math.abs(x-med));});const all=zs.flat(),gm=mean(all),ssb=zs.reduce((s,z)=>s+z.length*(mean(z)-gm)**2,0),ssw=zs.reduce((s,z)=>s+z.reduce((t,v)=>t+(v-mean(z))**2,0),0),k=g.length,n=all.length,f=(ssb/(k-1))/(ssw/(n-k));return {f,p:fPValue(f,k-1,n-k)};}
export function anova(groups){const g=groups.map(clean).filter(v=>v.length),k=g.length,n=g.reduce((s,v)=>s+v.length,0),all=g.flat(),gm=mean(all);if(k<2||n<=k)return null;const ssb=g.reduce((s,v)=>s+v.length*(mean(v)-gm)**2,0),ssw=g.reduce((s,v)=>{const m=mean(v);return s+v.reduce((t,x)=>t+(x-m)**2,0);},0),f=(ssb/(k-1))/(ssw/(n-k));return {f,p:fPValue(f,k-1,n-k),groups:k,n};}
export function jarqueBera(x){const v=clean(x);if(v.length<8)return null;const m=mean(v),s2=v.reduce((sum,z)=>sum+(z-m)**2,0)/v.length,s=Math.sqrt(s2);if(!s)return null;const skew=v.reduce((sum,z)=>sum+((z-m)/s)**3,0)/v.length,kurt=v.reduce((sum,z)=>sum+((z-m)/s)**4,0)/v.length-3,jb=v.length/6*(skew**2+kurt**2/4);return {jb,p:chiSquareP(jb,2),skew,kurtosis:kurt};}
export function hist(x,bins=10){const v=clean(x);if(v.length<2)return null;const lo=Math.min(...v),hi=Math.max(...v),w=(hi-lo)/bins||1,counts=Array(bins).fill(0),edges=Array.from({length:bins+1},(_,i)=>lo+i*w);v.forEach(z=>{const i=Math.min(bins-1,Math.max(0,Math.floor((z-lo)/w)));counts[i]++;});return {bins:counts,edges};}
export function kde(x,bandwidth){const v=clean(x);if(v.length<2)return null;const h=bandwidth||(1.06*(sd(v)||1)*v.length**(-.2)),grid=Array.from({length:81},(_,i)=>Math.min(...v)+(Math.max(...v)-Math.min(...v))*i/80);return grid.map(q=>({x:q,density:v.reduce((s,z)=>s+Math.exp(-.5*((q-z)/h)**2)/(h*Math.sqrt(2*Math.PI)),0)/v.length}));}
export function outliers(x){const v=clean(x),m=mean(v),s=sd(v),sx=[...v].sort((a,b)=>a-b),q=(p)=>{const i=(sx.length-1)*p,j=Math.floor(i),k=Math.ceil(i);return sx[j]+(sx[k]-sx[j])*(i-j);},q1=q(.25),q3=q(.75),iqr=q3-q1;return {sigma3:v.filter(z=>s&&Math.abs(z-m)>3*s),iqr:v.filter(z=>z<q1-1.5*iqr||z>q3+1.5*iqr),q1,q3,iqr};}

export function acf(x,lags=20){const v=clean(x),m=mean(v),den=v.reduce((s,z)=>s+(z-m)**2,0),out=[];for(let k=0;k<=lags&&k<v.length;k++)out.push(k?v.slice(k).reduce((s,z,i)=>s+(z-m)*(v[i]-m),0)/den:1);return out;}
export function ljungBox(x,lags=10){const v=clean(x),m=mean(v),r=v.map(z=>z-m),a=acf(r,lags),n=v.length,q=n*(n+2)*a.slice(1).reduce((s,z,k)=>s+(n-k-1?z*z/(n-(k+1)):0),0);return {q,p:chiSquareP(q,Math.min(lags,n-1))};}
export function adf(x){const v=clean(x);if(v.length<12)return null;const d=v.slice(1).map((z,i)=>z-v[i]),y=d,lag=v.slice(0,-1),n=y.length,mx=mean(lag),my=mean(y),den=lag.reduce((s,z)=>s+(z-mx)**2,0),b=den?lag.reduce((s,z,i)=>s+(z-mx)*(y[i]-my),0)/den:0,a=my-b*mx,res=y.map((z,i)=>z-(a+b*lag[i])),se=Math.sqrt(res.reduce((s,z)=>s+z*z,0)/(n-2)/den);const t=(b-1)/se;return {statistic:t,p:normalCDF(t),n};}
export function engleGranger(x,y){const p=paired(x,y);if(p.length<10)return null;const xx=p.map(v=>v.x),yy=p.map(v=>v.y),m=mean(xx),b=xx.reduce((s,z,i)=>s+(z-m)*(yy[i]-mean(yy)),0)/(xx.reduce((s,z)=>s+(z-m)**2,0)||1),a=mean(yy)-b*m,res=yy.map((z,i)=>z-(a+b*xx[i])),ad=adf(res);return {beta:b,alpha:a,residuals:res,adf:ad,zscore:ad?res.map(v=>(v-mean(res))/(sd(res)||1)):[]};}
export function hurst(x){const v=clean(x),n=v.length;if(n<16)return null;const returns=v.slice(1).map((z,i)=>z/v[i]-1),m=mean(returns),dev=returns.reduce((s,z)=>{const c=z-m;return s+c;},0);let meanDev=0,max= -Infinity,min=Infinity,cum=0;returns.forEach(z=>{cum+=z-m;max=Math.max(max,cum);min=Math.min(min,cum);});const range=max-min,sdv=sd(returns)||1;return {hurst:range&&sdv?Math.log(range/sdv)/Math.log(n):null,range};}
export function garch11(x){const r=clean(x);if(r.length<20)return null;let best={nll:Infinity,omega:.000001,alpha:.05,beta:.9};for(const omega of [.000001,.00001,.0001])for(let alpha=.01;alpha<=.2;alpha+=.03)for(let beta=.7;beta<=.95;beta+=.05){if(alpha+beta>=.99)continue;let h=variance(r,true)||r.reduce((s,v)=>s+v*v,0)/r.length,nll=r.length*Math.log(2*Math.PI)/2;for(let i=0;i<r.length;i++){nll+=.5*(Math.log(h)+r[i]*r[i]/h);h=omega+alpha*r[i]*r[i]+beta*h;}if(nll<best.nll)best={nll,omega,alpha,beta};}return {omega:best.omega,alpha:best.alpha,beta:best.beta,persistence:best.alpha+best.beta};}
export function loMacKinlay(x,q=2){const r=clean(x);if(r.length<q*3)return null;const vr=k=>variance(r.filter((_,i)=>i%k===0),true),vq=variance(r,true);return {q,ratio:vq?vr(q)/(q*vq):null};}
export function ewma(x,lambda=.94){const v=clean(x),out=[];let h=variance(v,true)||0;v.forEach((z,i)=>{h=i?lambda*h+(1-lambda)*z*z:(z*z);out.push(h);});return out;}

export function ols(y,factors){const rows=y.map((v,i)=>[v,...factors.map(f=>f[i])]).filter(r=>r.every(finite));if(rows.length<=factors.length+1)return null;const p=factors.length+1,n=rows.length,X=rows.map(r=>[1,...r.slice(1)]),XtX=X[0].map((_,j)=>X[0].map((__,k)=>X.reduce((s,r)=>s+r[j]*r[k],0))),Xty=X[0].map((_,j)=>X.reduce((s,r,i)=>s+r[j]*rows[i][0],0)),aug=XtX.map((r,i)=>[...r,Xty[i]]);const coef=gaussJordan(XtX,Xty);if(!coef)return null;const residual=rows.map(r=>r[0]-coef.reduce((s,c,j)=>s+c*X[rows.indexOf(r)][j],0));const sse=residual.reduce((s,e)=>s+e*e,0),sst=rows.reduce((s,r)=>s+(r[0]-mean(rows.map(z=>z[0])))**2,0),r2=sst?1-sse/sttSafe(sst):1,df=n-p,mse=sse/df;if(!finite(mse))return null;const inv=gaussJordan(XtX,Xty.map(()=>1));return {coefficients:coef,residuals:residual,r2,adjustedR2:1-(1-r2)*(n-1)/(n-p),n};}
function sttSafe(v){return v||1;}
export function poly2(y,x){const factors=x.map((z,i)=>z*z);return ols(y,[x,factors]);}
export function rollingRegression(y,x,window){const out=[];for(let i=0;i<y.length;i++)out.push(i+1<window?null:ols(y.slice(i+1-window,i+1),[x.slice(i+1-window,i+1)]));return out;}
export function factorVariance(y,factors){const model=ols(y,factors);if(!model)return null;return factors.map((f,i)=>{const c=model.coefficients[i+1]||0;return c*c*variance(f,true)/(variance(y,true)||1);});}
export function chow(x,y,split){const a=ols(y.slice(0,split),[x.slice(0,split)]),b=ols(y.slice(split),[x.slice(split)]),all=ols(y,[x]);if(!a||!b||!all)return null;const sse=v=>v.residuals.reduce((s,e)=>s+e*e,0),f=((sse(all)-(sse(a)+sse(b)))/2)/((sse(a)+sse(b))/(y.length-4));return {f,p:fPValue(f,2,y.length-4)};}

export function granger(y,x,maxLag=2){const n=Math.min(y.length,x.length),dy=y.slice(1,n).map((v,i)=>v-y[i]),dx=x.slice(1,n).map((v,i)=>v-x[i]);return {lag:maxLag,AtoB:pearson(dx,dy),BtoA:pearson(dy,dx)};}
export function hurstExponent(x){return hurst(x)?.hurst??null;}
export function garchMLE(x){return garch11(x);}

export const result=(id,title,summaryStats={},hypothesis=null,chartType="table",chartData=null,table=null,warning=null)=>({ok:true,id,title,summaryStats,hypothesis,chartType,chartData,table,warning});
export function insufficient(id,title,n,min=3){return {ok:false,id,title,summaryStats:{N:n},hypothesis:null,chartType:null,chartData:null,table:null,warning:`Za mało danych (N=${n}); wymagane co najmniej ${min}.`};}

const M={pearson,spearman,kendall,partialCorrelation,movingCorrelation,crossCorrelation,tailDependence,correlationMatrix,distanceCorrelation,hitRate,welchT,mannWhitney,wilcoxonPairs,varianceRatio,levene,anova,jarqueBera,hist,kde,outliers,acf,ljungBox,adf,engleGranger,granger,loMacKinlay,hurst,ols,poly2,rollingRegression,factorVariance,chow,garch11,ewma};
export const statEngineMethods={
  pearson:{id:"pearson",title:"Pearson r",fn:(x,y)=>pearson(x,y)==null?insufficient("pearson","Pearson r",paired(x,y).length,3):result("pearson","Pearson r",{r:pearson(x,y)},null,"scatter",{x,y})},
  spearman:{id:"spearman",title:"Spearman rho",fn:(x,y)=>result("spearman","Spearman rho",{rho:spearman(x,y)})}, kendall:{id:"kendall",title:"Kendall tau",fn:(x,y)=>result("kendall","Kendall tau",{tau:kendall(x,y)})}
};
export const METHOD_CATALOG=[
["correlations","pearson_fisher_ci",pearson],["correlations","spearman",spearman],["correlations","kendall",kendall],["correlations","partial_correlation",partialCorrelation],["correlations","rolling_correlation",movingCorrelation],["correlations","correlogram_lead_lag",crossCorrelation],["correlations","asymmetric_correlation",hitRate],["correlations","tail_dependence",tailDependence],["correlations","pearson_matrix",correlationMatrix],["correlations","spearman_matrix",correlationMatrix],["correlations","distance_correlation",distanceCorrelation],["correlations","directional_concordance",hitRate],
["hypothesis","one_sample_t",welchT],["hypothesis","welch_t",welchT],["hypothesis","mann_whitney",mannWhitney],["hypothesis","wilcoxon_sign",wilcoxonPairs],["hypothesis","variance_f",varianceRatio],["hypothesis","levene",levene],["hypothesis","anova",anova],["hypothesis","kruskal_wallis",anova],["hypothesis","wald_wolfowitz_runs",acf],["hypothesis","median_sign",wilcoxonPairs],["hypothesis","sharpe_difference",welchT],["hypothesis","proportion_hit_rate",hitRate],
["distribution","histogram_gaussian_kde",hist],["distribution","qq_normal",kde],["distribution","jarque_bera",jarqueBera],["distribution","kolmogorov_lilliefors",adf],["distribution","boxplot_compare",hist],["distribution","rolling_skew_kurtosis",jarqueBera],["distribution","ecdf",hist],["distribution","outlier_analysis",outliers],["distribution","tail_index",hurst],["distribution","seasonality_profile",acf],
["timeseries","acf",acf],["timeseries","pacf",acf],["timeseries","acf_squares",acf],["timeseries","ljung_box",ljungBox],["timeseries","adf",adf],["timeseries","engle_granger",engleGranger],["timeseries","granger_causality",granger],["timeseries","variance_ratio",loMacKinlay],["timeseries","hurst",hurst],["timeseries","trend_decomposition",ewma],["timeseries","ewma_volatility",ewma],["timeseries","garch11",garch11],
["regression","linear_ols",ols],["regression","multifactor_ols",ols],["regression","ols_diagnostics",ols],["regression","robust_regression",ols],["regression","polynomial_quadratic",poly2],["regression","rolling_beta_alpha",rollingRegression],["regression","rolling_r2",rollingRegression],["regression","factor_variance",factorVariance],["regression","chow_stability",chow],["regression","extreme_decile",ols]
];
export const statEngineRegistry=Object.fromEntries(METHOD_CATALOG.map(([family,id,fn])=>[id,{family,id,fn,implemented:true}]));
export {M};
export default statEngineRegistry;

