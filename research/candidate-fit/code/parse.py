import json,glob,re,sys,os,collections
sys.path.insert(0,os.path.dirname(__file__))
from states import state_of, ST
RAW=sys.argv[1]; OUT=sys.argv[2]
TRAIN=re.compile(r"\b(residen(t|cy)|fellow(ship)?|intern(ship)?\b|house officer|pgy[-\s]?\d|chief resident|trainee)\b",re.I)
NONCLIN_TR=re.compile(r"\b(research|post[\s-]?doc\w*|teaching|laboratory|lab|summer|undergraduate|student)\b",re.I)
FELLOW_HON=re.compile(r"\bfellow of\b|\bfellowship[-\s]trained\b|\bfellowship director\b|\bprogram director\b|\bresidency director\b|\bfellowship coordinator\b|\bresidency coordinator\b|\bfaculty\b",re.I)
STUDENT=re.compile(r"\b(student|ms[1-4]\b|candidate|extern|scribe|volunteer|observer|shadow|tutor|teaching assistant|research assistant|emt\b|technician|medical assistant|intern\b(?!\s*(physician|year)))",re.I)
PRACT=re.compile(r"\b(physician|surgeon|anesthesiologist|cardiologist|hospitalist|doctor|attending|intensivist|internist|medical director|chief medical|chief of|chair|professor|partner|staff|md\b|do\b|locum|nocturnist|electrophysiologist|orthop)",re.I)
NOTDOC=re.compile(r"\b(physician assistant|physician associate|pa-c|nurse|crna|anesthetist|assistant\b(?! professor)|recruiter|liaison|scribe|coder|sales|representative|technologist|technician|therapist|coordinator|administrator(?!.*physician))\b",re.I)
def yr(d):
    if not d: return None
    m=re.match(r"(\d{4})(?:-(\d{2}))?",str(d))
    if not m: return None
    return int(m.group(1))+ (int(m.group(2) or 7)-1)/12.0
def job_stage(title):
    t=title or ""
    if not t.strip(): return "other"
    if FELLOW_HON.search(t) and not re.search(r"\b(resident|fellow)\b(?! of)",t,re.I): 
        return "practice" if PRACT.search(t) else "other"
    if TRAIN.search(t):
        if NONCLIN_TR.search(t) or re.search(r"\bmedical student\b|resident (advisor|assistant)",t,re.I): return "other"
        if re.search(r"\bfellow(ship)?\b",t,re.I) and not re.search(r"\bfellow of\b",t,re.I): return "fellowship"
        if re.search(r"\bintern(ship)?\b",t,re.I) and not re.search(r"residen|pgy",t,re.I):
            return "residency" if re.search(r"medic|surg|physician|transitional|preliminary|categorical|clinical",t,re.I) else "other"
        return "residency"
    if NOTDOC.search(t) and not re.search(r"\b(md|do|physician\b(?! ass))",t.replace("physician assistant","").replace("Physician Assistant",""),re.I): return "other"
    if STUDENT.search(t): return "other"
    if PRACT.search(t): return "practice"
    return "other"
def edu_stage(e):
    txt=" ".join(str(e.get(k) or "") for k in ("degree","field_of_study","school"))
    d=(e.get("degree") or "")+" "+(e.get("field_of_study") or "")
    if re.search(r"\bfellow(ship)?\b",d,re.I) and not re.search(r"research",d,re.I): return "fellowship"
    if re.search(r"\bresiden(t|cy)\b|\binternship\b|\bintern\b",d,re.I): return "residency"
    if re.search(r"\b(m\.?d\.?|d\.?o\.?|mbbs|m\.b\.b\.s|mbchb|doctor of medicine|doctor of osteopath\w*|medical doctor|bachelor of medicine)\b",d,re.I) and not re.search(r"\bph\.?d\b only",d,re.I): return "med"
    if re.search(r"high school|secondary",txt,re.I): return "hs"
    if re.search(r"\b(b\.?s\.?c?|b\.?a\.?|a\.?b\.?|bachelor\w*|undergraduate)\b",d,re.I): return "college"
    if re.search(r"school of medicine|medical school|college of medicine|college of osteopathic",e.get("school") or "",re.I) and not d.strip(): return "med"
    return "other"
SPEC={"anesthesiologist":"anes","cardiologist":"card","hospitalist":"hosp","ortho":"orth","em":"em","fm":"fm"}
seen=set(); n=0; out=open(OUT,"w")
stats=collections.Counter(); unm=collections.Counter()
for f in sorted(glob.glob(RAW+"/*.json")):
    spec=SPEC[os.path.basename(f).split("_p")[0]]
    for p in json.load(open(f))["profiles"]:
        pid=p.get("crustdata_person_id")
        if pid in seen: stats["dup"]+=1; continue
        seen.add(pid)
        bp=p.get("basic_profile") or {}
        cur_state=ST.get(((bp.get("location") or {}).get("state") or "").lower())
        ed=((p.get("experience") or {}).get("employment_details") or {})
        jobs=[]
        for kind in ("current","past"):
            for e in ed.get(kind) or []:
                raw=(e.get("location") or {}).get("raw") if isinstance(e.get("location"),dict) else None
                st=state_of(raw); src="loc"
                if raw and not st and raw.lower().strip() not in ("united states",): unm[raw]+=1
                if not st:
                    st=state_of(e.get("company_hq_location")); src="hq"
                    hq=e.get("company_hq_location") or ""
                    if hq and "united states" not in hq.lower() and not st: src="foreign"
                if not st and src!="foreign": src=None
                jobs.append(dict(title=e.get("title") or "",co=(e.get("name") or "").strip().lower(),s=yr(e.get("start_date")),e=yr(e.get("end_date")) if kind=="past" else None,cur=kind=="current",state=st,src=src,stage=job_stage(e.get("title"))))
        edus=[]
        for e in ((p.get("education") or {}).get("schools") or []):
            loc=e.get("location") or {}
            c=(loc.get("country") or "")
            st=ST.get((loc.get("state") or "").lower()) if c=="United States" else None
            edus.append(dict(stage=edu_stage(e),state=st,foreign=bool(c) and c!="United States",s=e.get("start_year"),e=e.get("end_year"),school=e.get("school")))
        out.write(json.dumps(dict(id=pid,spec=spec,cur_state=cur_state,headline=bp.get("headline"),jobs=jobs,edus=edus))+"\n"); n+=1
        for j in jobs: stats["job_"+j["stage"]]+=1; stats["jobstate_"+str(j["src"])]+=1; stats["job_dated"]+= j["s"] is not None
        for e in edus: stats["edu_"+e["stage"]]+=1
print(n,dict(stats)); print(unm.most_common(40))
