# Round 27 (Werner): dumps José's Python reference enumeration (scripts/menu-1-lakh/build.py) as JSON for
# crosscheck.ts. Usage: python3 services/orders/scripts/menu-gen/pydump.py services/orders/scripts/menu-1-lakh <out.json>
import sys, json, time
sys.path.insert(0, sys.argv[1])
t=time.time()
import build
out = {fk: [dict({k:(sorted(v) if isinstance(v,set) else v) for k,v in d.items()}) for d in ds.values()] for fk, ds in build.ALL.items()}
caps = {p["id"]: p["capacity"] for p in build.PLANS}
json.dump({"all": out, "caps": caps}, open(sys.argv[2], "w"))
print("py secs", time.time()-t, sum(len(v) for v in out.values()))
