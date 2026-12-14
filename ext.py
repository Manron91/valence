import json, math
from mendeleev.fetch import fetch_table, fetch_ionization_energies
t=fetch_table('elements').set_index('atomic_number')
ie=fetch_ionization_energies(degree=[1,2])
F=96.485332
out=[]
def r(x,n=0):
    if x is None or (isinstance(x,float) and math.isnan(x)): return None
    return round(float(x),n) if n else int(round(float(x)))
for z,row in t.iterrows():
    if z>118: continue
    out.append(dict(z=int(z),s=row.symbol,n=row['name'],m=round(float(row.atomic_weight),3),
      g=None if (row.group_id is None or (isinstance(row.group_id,float) and math.isnan(row.group_id))) else int(row.group_id),
      p=int(row.period),b=row.block,c=row.electronic_configuration,
      ie=r(ie.loc[z,'IE1']*F) if not math.isnan(ie.loc[z,'IE1']) else None,
      ie2=r(ie.loc[z,'IE2']*F) if z in ie.index and not math.isnan(ie.loc[z,'IE2']) else None,
      ea=r(row.electron_affinity*F) if row.electron_affinity==row.electron_affinity and row.electron_affinity is not None else None,
      en=r(row.en_pauling,2), rc=r(row.covalent_radius_pyykko)))
json.dump(out,open('el.json','w'),separators=(',',':'))
for e in out:
    if e['s'] in ('H','He','Be','B','N','O','F','Cl','Cr','Cu','Pd','Gd','Ga','Al','Au','Hg','La','Lu','Ce','Th','Og','Nb','Pt'): print(e)
