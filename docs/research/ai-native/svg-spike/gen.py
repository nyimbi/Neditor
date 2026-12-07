import json,random
from PIL import Image,ImageDraw,ImageFont
F=lambda s:ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf",s)
truth={}
def save(name,im,labels): im.save(name+".png"); truth[name]=labels
def box(d,xy,t,s=34):
    d.rounded_rectangle(xy,16,outline="black",width=4,fill="#e8f0fe")
    d.text(((xy[0]+xy[2])/2,(xy[1]+xy[3])/2),t,font=F(s),fill="black",anchor="mm")
def arrow(d,a,b):
    d.line([a,b],fill="black",width=4); x,y=b
    d.polygon([(x,y),(x-18,y-10),(x-18,y+10)] if a[1]==b[1] else [(x,y),(x-10,y-18),(x+10,y-18)],fill="black")
# flowchart
im=Image.new("RGB",(1600,1100),"white"); d=ImageDraw.Draw(im)
L=["Submit invoice","Validate fields","Amount over 5000","Director approval","Schedule payment","Archive record"]
P=[(80,100),(600,100),(1120,100),(1120,500),(600,500),(80,500)]
for t,(x,y) in zip(L,P): box(d,(x,y,x+380,y+150),t)
arrow(d,(460,175),(600,175)); arrow(d,(980,175),(1120,175)); arrow(d,(1310,250),(1310,500))
d.line([(1120,575),(980,575)],fill="black",width=4); d.line([(600,575),(460,575)],fill="black",width=4)
save("flowchart",im,L)
# bar chart
im=Image.new("RGB",(1400,1000),"white"); d=ImageDraw.Draw(im)
d.text((700,60),"Revenue by region 2026",font=F(48),fill="black",anchor="mm")
data=[("Nairobi",412),("Lagos",367),("Cairo",295),("Accra",138)]
d.line([(150,850),(1300,850)],fill="black",width=4)
for i,(n,v) in enumerate(data):
    x=220+i*270; d.rectangle([x,850-v*1.6,x+160,850],fill="#275DA8")
    d.text((x+80,850-v*1.6-30),str(v),font=F(34),fill="black",anchor="mm"); d.text((x+80,895),n,font=F(34),fill="black",anchor="mm")
save("barchart",im,["Revenue by region 2026"]+[n for n,_ in data]+[str(v) for _,v in data])
# dense architecture: 20 small labelled boxes
im=Image.new("RGB",(2000,1500),"white"); d=ImageDraw.Draw(im)
names="Gateway Auth Billing Ledger Search Indexer Mailer Scheduler Cache Queue Webhooks Reports Exports Storage Metrics Tracing Alerts Billing-API Registry Vault".split()
for i,t in enumerate(names):
    x,y=60+(i%5)*385,80+(i//5)*360; box(d,(x,y,x+300,y+130),t,30)
    if i%5<4: arrow(d,(x+300,y+65),(x+385,y+65))
save("architecture",im,names)
json.dump(truth,open("truth.json","w"))
