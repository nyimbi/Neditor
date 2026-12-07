from PIL import Image, ImageOps
for n in ("flowchart","barchart","architecture","sketch"):
    im=Image.open(n+".png").convert("RGB")
    ImageOps.pad(im,(2048,2048),method=Image.Resampling.BICUBIC,color=(127,127,127)).save(n+"-2048.png")
