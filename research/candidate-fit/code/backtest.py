import json,sys,os,numpy as np,collections,random
sys.path.insert(0,os.path.dirname(__file__))
from adj import ADJ,STATES
import model as M
from sklearn.linear_model import LogisticRegression
SI=M.SI; S=len(STATES)
people=json.load(open("people2.json")); ev=M.ev
def snapshot(p,T,H=5.0):
    """state of the world for person p at time T; outcome over (T, T+H]"""
    sp=[d for d in p["spells"]]
    before=[d for d in sp if d["s"]<T]; after=[d for d in sp if T<=d["s"]<T+H]
    tend=p["tend"] if p["tend_src"]=="train" else None
    if before:
        cur=before[-1]
        if not cur["state"] or cur["state"] not in SI: return None
        # still active at T? (ended before T with nothing else -> skip unless later spell)
        kind="practice"; origin=cur["state"]
        pj=sorted({d["state"] for d in before[:-1] if d["state"]})
        career=T-(tend if tend and tend<T else before[0]["s"]); tenure=T-cur["s"]; nprior=len(before)-1
    elif tend and T<=tend<T+H and p["last_tr"] in SI:
        kind="trainee"; origin=p["last_tr"]; pj=[]; career=0; tenure=0; nprior=0
    else: return None
    new=[d for d in after if d["state"] in SI]
    return dict(id=p["id"],spec=p["spec"],kind=kind,origin=origin,pj=pj,ties=p["ties"],career=career,tenure=tenure,nprior=nprior,
                moved=len(after)>0,dests=sorted({d["state"] for d in new}),first=(kind=="trainee"))
def hz_X(s):
    c=s["career"]; t=s["tenure"]
    return [c<3,3<=c<6,6<=c<11,11<=c<21,t<2,2<=t<4,4<=t<7,s["nprior"]==0,min(s["nprior"],4),s["spec"]=="em",s["spec"]=="hosp",s["spec"]=="orth",s["spec"]=="card",s["spec"]=="fm"]
HN=["career<3","career3-5","career6-10","career11-20","tenure<2","tenure2-3","tenure4-6","first_position","n_prior_moves","em","hosp","orth","card","fm"]
def run(T,verbose=True):
    # hazard: train on snapshot at T-5, outcomes (T-5,T]
    tr=[s for s in (snapshot(p,T-5) for p in people) if s and s["kind"]=="practice"]
    clf=LogisticRegression(C=1.0,max_iter=2000).fit(np.array([hz_X(s) for s in tr],float),[s["moved"] for s in tr])
    te=[s for s in (snapshot(p,T) for p in people) if s]
    pr=[s for s in te if s["kind"]=="practice"]
    h=clf.predict_proba(np.array([hz_X(s) for s in pr],float))[:,1]
    from sklearn.metrics import roc_auc_score
    auc=roc_auc_score([s["moved"] for s in pr],h)
    for s,hh in zip(pr,h): s["h"]=hh
    trn=[s for s in te if s["kind"]=="trainee"]
    for s in trn: s["h"]=0.9
    # destination models trained on events before T
    ls=M.size_from([e for e in ev if e["t"]<T])
    b1,_,_=M.fit([e for e in ev if e["k"]==0 and e["t"]<T],ls); b2,_,_=M.fit([e for e in ev if e["k"]>0 and e["t"]<T],ls)
    N=len(te); P=np.zeros((N,S)); Y=np.zeros((N,S),bool); INS=np.zeros((N,S),bool); TIE=np.zeros((N,S),bool); PJ=np.zeros((N,S),bool); H=np.zeros(N)
    for i,s in enumerate(te):
        e=dict(origin=s["origin"],ties=s["ties"],pj=s["pj"])
        X=M.X_of(e,ls); u=X@(b1 if s["first"] else b2); u-=u.max(); p=np.exp(u); p/=p.sum()
        P[i]=p*s["h"]; H[i]=s["h"]
        for d in s["dests"]: Y[i,SI[d]]=True
        INS[i,SI[s["origin"]]]=True
        TIE[i]=(X[:,1]+X[:,2]+X[:,3]+X[:,4]+X[:,5]+X[:,6])>0; PJ[i]=X[:,6]>0
    res=dict(T=T,n=N,practice=len(pr),trainees=len(trn),hazard_auc=auc,positives=int(Y.sum()))
    grp={"in state":INS,"out of state, tied":(~INS)&TIE,"out of state, worked there before":(~INS)&PJ,"out of state, no tie":(~INS)&(~TIE)}
    res["groups"]={k:dict(pairs=int(m.sum()),hires=int((Y&m).sum()),rate_per_100=round(100*(Y&m).sum()/m.sum(),3)) for k,m in grp.items()}
    rng=np.random.default_rng(0)
    def topk(score,K):
        hit=0
        for j in range(S):
            idx=np.argsort(-(score[:,j]+rng.random(N)*1e-9))[:K]; hit+=Y[idx,j].sum()
        return int(hit)
    cur=INS.astype(float)
    cur_h=INS*H[:,None]
    res["topk"]={}
    for K in (10,25,50,100):
        res["topk"][K]=dict(current_location=topk(cur,K),current_location_plus_timing=topk(cur_h,K),full_model=topk(P,K))
    # share of top-K that is out of state under full model
    K=50; oos=0
    for j in range(S):
        idx=np.argsort(-P[:,j])[:K]; oos+=(~INS[idx,j]).sum()
    res["full_model_top50_out_of_state_share"]=round(oos/(K*S),3)
    # calibration by decile of P
    flat=P.ravel(); y=Y.ravel(); order=np.argsort(flat); cal=[]
    for lo,hi in ((0.5,0.9),(0.9,0.99),(0.99,0.999),(0.999,1.0)):
        sl=order[int(lo*len(order)):int(hi*len(order))]; cal.append((f"{lo}-{hi}",round(float(flat[sl].mean()),4),round(float(y[sl].mean()),4)))
    res["calibration_pred_vs_actual"]=cal
    res["hazard_coefs"]=dict(zip(HN,np.round(clf.coef_[0],2).tolist())); res["hazard_intercept"]=round(float(clf.intercept_[0]),2)
    return res
if __name__=="__main__":
    for T in (2021.0,2019.0):
        print(json.dumps(run(T),indent=1))
