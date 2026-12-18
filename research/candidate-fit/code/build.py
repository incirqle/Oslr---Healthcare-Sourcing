import json,sys,collections,math
P=[json.loads(l) for l in open(sys.argv[1])]
# employer -> state resolution: trust location; trust HQ only for single-state employers
loc=collections.defaultdict(collections.Counter)
for p in P:
    for j in p["jobs"]:
        if j["src"]=="loc" and j["co"]: loc[j["co"]][j["state"]]+=1
multi=set(); modal={}
for co,c in loc.items():
    n=sum(c.values()); top,k=c.most_common(1)[0]
    if n>=5 and k/n<0.8: multi.add(co)
    elif n>=3 and k/n>=0.8: modal[co]=top
NATIONAL=("teamhealth","team health","envision","us acute care","usacs","vituity","sound physicians","apollomd","scp health","schumacher","us army","u.s. army","us navy","u.s. navy","united states navy","united states army","air force","veterans","department of defense","locum","comphealth","weatherby","amn ","mednax","pediatrix","sheridan","north american partners","usap","us anesthesia","envision","emcare","hca ","kaiser","commonspirit","dignity","ascension","providence","trinity health","tenet","self-employed","self employed","independent","freelance","indian health","public health service","teladoc","telehealth","amwell","optum","unitedhealth","cvs","humana","oak street","chenmed","concentra","american physician partners","alteon","envision physician","ipc ","sound ","intermountain","advocate","atrium","banner","sutter","mayo clinic","cleveland clinic")
def jstate(j):
    if j["src"]=="loc": return j["state"],"loc"
    co=j["co"]
    if co in modal: return modal[co],"modal"
    if j["src"]=="hq" and co not in multi and not any(k in co for k in NATIONAL): return j["state"],"hq"
    return None,None
ev=[];people=[];st=collections.Counter()
for p in P:
    tr=[];
    for j in p["jobs"]:
        if j["stage"] in("residency","fellowship"):
            s,_=jstate(j); end=j["e"] if j["e"] else (None if not j["cur"] else 9999)
            tr.append(dict(stage=j["stage"],state=s,s=j["s"],e=end,foreign=j["src"]=="foreign"))
    med=[];col=[];hs=[]
    for e in p["edus"]:
        if e["stage"] in("residency","fellowship"): tr.append(dict(stage=e["stage"],state=e["state"],s=e["s"],e=(e["e"]+0.5 if e["e"] else None),foreign=e["foreign"]))
        elif e["stage"]=="med": med.append(e)
        elif e["stage"]=="college": col.append(e)
        elif e["stage"]=="hs": hs.append(e)
    intraining=any(t["e"]==9999 for t in tr)
    ends=[t["e"] for t in tr if t["e"] and t["e"]!=9999]
    tend=max(ends) if ends else None; tend_src="train"
    medend=max([m["e"] for m in med if m["e"]],default=None)
    if tend is None and medend: tend=medend+4.5; tend_src="est"
    # employer spells among practice jobs
    sp={}
    for j in p["jobs"]:
        if j["stage"]!="practice" or j["s"] is None or not j["co"]: continue
        s,src=jstate(j)
        d=sp.setdefault(j["co"],dict(co=j["co"],s=j["s"],e=j["e"],cur=j["cur"],states=collections.Counter(),srcs=set()))
        d["s"]=min(d["s"],j["s"]); d["cur"]=d["cur"] or j["cur"]
        d["e"]=None if d["cur"] else max(d["e"] or 0,j["e"] or 0) or None
        if s: d["states"][s]+=1; d["srcs"].add(src)
    spells=sorted(sp.values(),key=lambda d:d["s"])
    for d in spells: d["state"]=d["states"].most_common(1)[0][0] if d["states"] else None; d["src"]="loc" if "loc" in d["srcs"] else ("modal" if "modal" in d["srcs"] else ("hq" if d["srcs"] else None))
    if tend: spells=[d for d in spells if d["s"]>=tend-1.0]
    ties=dict(res={t["state"] for t in tr if t["stage"]=="residency" and t["state"]},fel={t["state"] for t in tr if t["stage"]=="fellowship" and t["state"]},med={m["state"] for m in med if m["state"]},col={c["state"] for c in col if c["state"]},hs={h["state"] for h in hs if h["state"]})
    dated=[t for t in tr if t["state"] and t["e"]]
    last_tr=max(dated,key=lambda t:t["e"])["state"] if dated else (next(iter(ties["fel"]),None) or next(iter(ties["res"]),None))
    last_stage=max(dated,key=lambda t:t["e"])["stage"] if dated else None
    rec=dict(id=p["id"],spec=p["spec"],cur_state=p["cur_state"],tend=tend,tend_src=tend_src,intraining=intraining,ties={k:sorted(v) for k,v in ties.items()},last_tr=last_tr,img=any(m["foreign"] for m in med),
             spells=[dict(co=d["co"],s=d["s"],e=d["e"],cur=d["cur"],state=d["state"],src=d["src"]) for d in spells])
    people.append(rec)
    for k,d in enumerate(spells):
        if not d["state"]: st["dest_unknown"]+=1; continue
        if k==0:
            if not tend or tend_src!="train" or not last_tr: st["first_no_origin"]+=1; continue
            if d["s"]>tend+2.5: st["first_gap"]+=1; continue
            origin=last_tr; prior=[]
        else:
            origin=spells[k-1]["state"]
            if not origin: st["origin_unknown"]+=1; continue
            prior=sorted({x["state"] for x in spells[:k-1] if x["state"]})
        ev.append(dict(id=p["id"],spec=p["spec"],k=k,t=d["s"],origin=origin,dest=d["state"],src=d["src"],osrc=("train" if k==0 else spells[k-1]["src"]),ties=rec["ties"],pj=prior,ysince=(d["s"]-tend) if tend else None,tenure=(d["s"]-spells[k-1]["s"]) if k else None,last_stage=last_stage))
        st["ev_first" if k==0 else "ev_move"]+=1
json.dump(people,open("people2.json","w")); json.dump(ev,open("events.json","w"))
print(len(people),dict(st),"multi",len(multi),"modal",len(modal))
c=collections.Counter()
for p in people:
    for k in ("res","fel","med","col","hs"): c[k]+=bool(p["ties"][k])
    c["tend_train"]+=p["tend_src"]=="train" and p["tend"] is not None; c["tend_any"]+=p["tend"] is not None; c["intraining"]+=p["intraining"]; c["has_spell"]+=bool(p["spells"]); c["cur_state"]+=bool(p["cur_state"])
print(dict(c))
mv=[e for e in ev if e["k"]>0]
print("moves",len(mv),"interstate",sum(e["origin"]!=e["dest"] for e in mv), "first",sum(e["k"]==0 for e in ev),"first stay",sum(e["origin"]==e["dest"] for e in ev if e["k"]==0))
