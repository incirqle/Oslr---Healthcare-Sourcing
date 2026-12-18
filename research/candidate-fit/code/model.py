import json,sys,os,numpy as np,collections
from scipy.optimize import minimize
sys.path.insert(0,os.path.dirname(__file__))
from adj import ADJ,STATES
SI={s:i for i,s in enumerate(STATES)}; S=len(STATES)
ev=[e for e in json.load(open("events.json")) if e["origin"] in SI and e["dest"] in SI and 1985<=e["t"]<=2026.9]
FE=["origin","res","fel","med","col","hs","pj","adj","stack2","stack3","logsize"]
def size_from(events):
    c=np.ones(S)*0.5
    for e in events: c[SI[e["dest"]]]+=1
    return np.log(c/c.sum())
def X_of(e,logsize):
    X=np.zeros((S,len(FE)))
    o=SI[e["origin"]]; X[o,0]=1
    for k,name in enumerate(["res","fel","med","col","hs"]):
        for s in e["ties"][name]:
            if s in SI: X[SI[s],1+k]=1
    for s in e["pj"]:
        if s in SI and SI[s]!=o: X[SI[s],6]=1
    for s in ADJ[e["origin"]]: X[SI[s],7]=1
    n=X[:,1]+X[:,2]+X[:,3]
    X[:,8]=(n>=2); X[:,9]=(n>=3)
    X[:,10]=logsize
    return X
def fit(events,logsize,l2=1e-3,mask=None):
    Xs=np.stack([X_of(e,logsize) for e in events]); y=np.array([SI[e["dest"]] for e in events])
    if mask is not None: Xs=Xs*mask
    def nll(b):
        u=Xs@b; u-=u.max(1,keepdims=True); p=np.exp(u); p/=p.sum(1,keepdims=True)
        g=-(Xs[np.arange(len(y)),y]-(p[:,:,None]*Xs).sum(1)).sum(0)+2*l2*b
        return -np.log(p[np.arange(len(y)),y]).sum()+l2*(b**2).sum(),g
    r=minimize(nll,np.zeros(len(FE)),jac=True,method="L-BFGS-B")
    b=r.x; u=Xs@b; u-=u.max(1,keepdims=True); p=np.exp(u); p/=p.sum(1,keepdims=True)
    # standard errors from hessian
    H=np.zeros((len(FE),len(FE)))
    for i in range(len(y)):
        Xi=Xs[i]; pi=p[i]; m=pi@Xi
        H+=(Xi*pi[:,None]).T@Xi-np.outer(m,m)
    H+=2*l2*np.eye(len(FE))
    se=np.sqrt(np.diag(np.linalg.pinv(H)))
    return b,se,r.fun
def ll(events,logsize,b,mask=None):
    Xs=np.stack([X_of(e,logsize) for e in events]); y=np.array([SI[e["dest"]] for e in events])
    if mask is not None: Xs=Xs*mask
    u=Xs@b; u-=u.max(1,keepdims=True); p=np.exp(u); p/=p.sum(1,keepdims=True)
    py=p[np.arange(len(y)),y]; rank=(p>py[:,None]).sum(1)+1
    return np.log(py).mean(), (rank==1).mean(), (rank<=3).mean()
if __name__=="__main__":
    CUT=2021.0
    out={}
    for name,sel in (("first_job",lambda e:e["k"]==0),("job_change",lambda e:e["k"]>0)):
        E=[e for e in ev if sel(e)]; tr=[e for e in E if e["t"]<CUT]; te=[e for e in E if e["t"]>=CUT]
        ls=size_from([e for e in ev if e["t"]<CUT])
        b,se,_=fit(tr,ls)
        print(f"\n== {name}: train {len(tr)} (<2021)  test {len(te)} (2021+)")
        for f,bb,s in zip(FE,b,se): print(f"  {f:8s} coef {bb:6.2f}  se {s:4.2f}  odds x{np.exp(bb):7.1f}")
        # baselines on test
        m_size=np.zeros(len(FE)); m_size[10]=1
        m_orig=np.zeros(len(FE)); m_orig[[0,10]]=1
        m_noties=np.zeros(len(FE)); m_noties[[0,7,10]]=1
        for lab,mask in (("size only",m_size),("origin+size",m_orig),("origin+adjacent+size",m_noties),("full (ties)",None)):
            bb,_,_=fit(tr,ls,mask=mask); l,t1,t3=ll(te,ls,bb,mask)
            print(f"  TEST {lab:22s} loglik/event {l:6.3f}  top1 {t1:.3f}  top3 {t3:.3f}")
        # interstate-only test
        te2=[e for e in te if e["origin"]!=e["dest"]]
        for lab,mask in (("origin+adjacent+size",m_noties),("full (ties)",None)):
            bb,_,_=fit(tr,ls,mask=mask); l,t1,t3=ll(te2,ls,bb,mask)
            print(f"  TEST interstate only n={len(te2)} {lab:22s} loglik {l:6.3f} top1 {t1:.3f} top3 {t3:.3f}")
        bfull,sefull,_=fit(E,size_from(ev))
        out[name]=dict(features=FE,coef=bfull.tolist(),se=sefull.tolist(),n=len(E))
    out["logsize"]=dict(zip(STATES,size_from(ev).tolist()))
    json.dump(out,open("dest_model.json","w"),indent=1)
