import random,json,math
from PIL import Image,ImageDraw,ImageFont,ImageFilter
random.seed(7)
F=ImageFont.truetype("/System/Library/Fonts/Supplemental/Bradley Hand Bold.ttf",52)
im=Image.new("RGB",(1600,1100),(236,234,228)); d=ImageDraw.Draw(im)
def wob(a,b):
    pts=[(a[0]+(b[0]-a[0])*i/14+random.uniform(-5,5),a[1]+(b[1]-a[1])*i/14+random.uniform(-5,5)) for i in range(15)]
    d.line(pts,fill=(35,45,80),width=5,joint="curve")
def box(x,y,w,h,t):
    c=[(x,y),(x+w,y+6),(x+w-4,y+h),(x+5,y+h-5)]
    for i in range(4): wob(c[i],c[(i+1)%4])
    d.text((x+w/2,y+h/2),t,font=F,fill=(35,45,80),anchor="mm")
L=["Draft","Review","Approve","Publish","Rework"]
box(80,140,320,170,L[0]); box(600,120,330,170,L[1]); box(1160,150,330,170,L[2]); box(1150,650,340,170,L[3]); box(590,660,330,170,L[4])
for a,b in [((405,225),(590,210)),((935,205),(1150,235)),((1320,325),(1318,640)),((760,295),(752,655))]:
    wob(a,b); ang=math.atan2(b[1]-a[1],b[0]-a[0])
    for s in (0.5,-0.5): wob(b,(b[0]-34*math.cos(ang+s),b[1]-34*math.sin(ang+s)))
im=im.rotate(1.6,fillcolor=(236,234,228),resample=Image.Resampling.BICUBIC)
px=im.load()
for _ in range(60000):
    x,y=random.randrange(1600),random.randrange(1100); v=random.randint(-40,25); px[x,y]=tuple(max(0,min(255,c+v)) for c in px[x,y])
im.filter(ImageFilter.GaussianBlur(0.7)).save("sketch.png")
t=json.load(open("truth.json")); t["sketch"]=L; json.dump(t,open("truth.json","w"))
