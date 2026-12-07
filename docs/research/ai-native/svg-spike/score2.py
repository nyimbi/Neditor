import json,re,collections,xml.etree.ElementTree as ET,glob,os
truth=json.load(open("truth.json"))
for f in ["sketch"]+["stock-"+n for n in truth]:
    n=f.replace("stock-",""); raw=open(f+".out").read(); m=re.search(r"<svg.*</svg>",raw,re.S)
    if not m: print(f,"NO COMPLETE SVG", raw[:80].replace("\n"," ")); continue
    try: root=ET.fromstring(m.group())
    except Exception as e: print(f,"BAD XML",e); continue
    open(f+".svg","w").write(m.group())
    texts=[" ".join("".join(e.itertext()).split()) for e in root.iter() if e.tag.endswith("}text")]
    print(f,f"labels {sum(l in texts for l in truth[n])}/{len(truth[n])}","extra",[t for t in texts if t not in truth[n]][:5],dict(collections.Counter(e.tag.split('}')[1] for e in root.iter())))
