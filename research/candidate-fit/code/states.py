import re
ST = {"alabama":"AL","alaska":"AK","arizona":"AZ","arkansas":"AR","california":"CA","colorado":"CO","connecticut":"CT","delaware":"DE","district of columbia":"DC","florida":"FL","georgia":"GA","hawaii":"HI","idaho":"ID","illinois":"IL","indiana":"IN","iowa":"IA","kansas":"KS","kentucky":"KY","louisiana":"LA","maine":"ME","maryland":"MD","massachusetts":"MA","michigan":"MI","minnesota":"MN","mississippi":"MS","missouri":"MO","montana":"MT","nebraska":"NE","nevada":"NV","new hampshire":"NH","new jersey":"NJ","new mexico":"NM","new york":"NY","north carolina":"NC","north dakota":"ND","ohio":"OH","oklahoma":"OK","oregon":"OR","pennsylvania":"PA","rhode island":"RI","south carolina":"SC","south dakota":"SD","tennessee":"TN","texas":"TX","utah":"UT","vermont":"VT","virginia":"VA","washington":"WA","west virginia":"WV","wisconsin":"WI","wyoming":"WY"}
ABBR = set(ST.values())
METRO = {"new york city":"NY","nyc":"NY","san francisco bay":"CA","bay area":"CA","los angeles":"CA","san diego":"CA","orange county":"CA","sacramento":"CA","boston":"MA","chicago":"IL","philadelphia":"PA","pittsburgh":"PA","atlanta":"GA","dallas":"TX","fort worth":"TX","houston":"TX","austin":"TX","san antonio":"TX","seattle":"WA","denver":"CO","phoenix":"AZ","tucson":"AZ","detroit":"MI","grand rapids":"MI","minneapolis":"MN","st. paul":"MN","twin cities":"MN","st. louis":"MO","saint louis":"MO","miami":"FL","fort lauderdale":"FL","tampa":"FL","orlando":"FL","jacksonville":"FL","cleveland":"OH","columbus, ohio":"OH","cincinnati":"OH","indianapolis":"IN","nashville":"TN","memphis":"TN","charlotte":"NC","raleigh":"NC","durham":"NC","baltimore":"MD","portland, oregon":"OR","salt lake":"UT","las vegas":"NV","milwaukee":"WI","madison, wisconsin":"WI","new orleans":"LA","oklahoma city":"OK","omaha":"NE","albuquerque":"NM","honolulu":"HI","louisville":"KY","lexington, kentucky":"KY","birmingham, alabama":"AL","richmond, virginia":"VA","hartford":"CT","new haven":"CT","providence":"RI","buffalo":"NY","rochester, new york":"NY","albany, new york":"NY","washington dc":"DC","washington d.c.":"DC","washington, dc":"DC","washington, d.c.":"DC","kansas city":"MO","boise":"ID","des moines":"IA","iowa city":"IA","ann arbor":"MI","charleston, south carolina":"SC","greenville, south carolina":"SC","hershey":"PA","stanford":"CA","palo alto":"CA"}
_names = sorted(ST, key=len, reverse=True)
def state_of(raw):
    if not raw or not isinstance(raw,str): return None
    s = raw.strip()
    low = s.lower()
    if low in ("united states","usa","us",""): return None
    if "washington dc" in low or "washington d.c" in low or "district of columbia" in low or "washington, dc" in low: return "DC"
    parts = [p.strip() for p in s.split(",")]
    # trailing abbreviation e.g. "Binghamton, NY"
    for p in reversed(parts):
        t = p.strip().upper().replace(".","")
        t = re.sub(r"\s+\d{5}(-\d{4})?$","",t)
        if t in ABBR and len(parts)>1: return t
    # explicit state names, prefer comma-separated part match
    for p in reversed(parts):
        pl = p.lower().strip()
        if pl in ST: return ST[pl]
    for n in _names:
        if re.search(r"\b"+re.escape(n)+r"\b", low):
            if n=="washington" and ("dc" in low or "d.c" in low): return "DC"
            if n in ("new york","washington") and False: pass
            return ST[n]
    for k,v in METRO.items():
        if k in low: return v
    return None
