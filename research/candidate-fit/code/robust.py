import json,sys,os,numpy as np
sys.path.insert(0,os.path.dirname(__file__))
import model as M
ev=M.ev; ls=M.size_from(ev)
people={p["id"]:p for p in json.load(open("people2.json"))}
def clean(e):
    # previous employer spell must have ended within a year of the new start (a real switch, not a second concurrent job)
    sp=people[e["id"]]["spells"]; prev=sp[e["k"]-1]
    return prev["e"] is not None and prev["e"]<=e["t"]+1.0
sets={"all job changes":[e for e in ev if e["k"]>0],
      "location-stated only":[e for e in ev if e["k"]>0 and e["src"]=="loc" and e["osrc"]=="loc"],
      "true switches only":[e for e in ev if e["k"]>0 and clean(e)],
      "interstate only":[e for e in ev if e["k"]>0 and e["origin"]!=e["dest"]]}
for n,E in sets.items():
    b,se,_=M.fit(E,ls)
    print(f"{n:22s} n={len(E):5d} "+"  ".join(f"{f}:x{np.exp(x):.1f}" for f,x in zip(M.FE,b) if f in("origin","res","fel","med","col","pj","adj","stack2")), " in-state share",round(np.mean([e['origin']==e['dest'] for e in E]),3))
# by specialty, first job
for sp in ("anes","card","hosp","orth","em","fm"):
    E=[e for e in ev if e["k"]==0 and e["spec"]==sp]; b,se,_=M.fit(E,ls,l2=0.05)
    print(f"first job {sp:5s} n={len(E):4d} "+"  ".join(f"{f}:x{np.exp(x):.1f}" for f,x in zip(M.FE,b) if f in("origin","res","fel","med","col")), " stay", round(np.mean([e['origin']==e['dest'] for e in E]),3))
