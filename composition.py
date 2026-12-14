"""Keep detection/erasing rectangles separate from Korean type areas."""
import cv2
import numpy as np


def coords(b):
    return (b['x'], b['y'], b['w'], b['h'])


def overlap(a, b):
    x,y,w,h = coords(a)
    u,v,s,t = coords(b)
    return max(0,min(x+w,u+s)-max(x,u))*max(0,min(y+h,v+t)-max(y,v))/min(w*h,s*t)


def paragraphs(gray, seg, boxes):
    # Vertical Japanese columns in neighbouring paragraphs often share one detection.
    span = min(gray.shape)
    candidates = []
    for b in boxes:
        x,y,w,h = coords(b)
        if h < max(span*.18, 1.45*w) or w < .056*span:
            candidates.append(b)
            continue
        crop = gray[y:y+h,x:x+w]
        ink = (seg[y:y+h,x:x+w]>.14) & (crop<175)
        rows = np.flatnonzero(ink.sum(1)>1)
        gap = max(9, span*.019, w*.087)
        cuts = [int((i+j)//2) for i,j in zip(rows,rows[1:]) if j-i>gap and min(i,h-j)>gap*2]
        if not cuts or len(cuts)>5 or np.median(crop)<210:
            candidates.append(b)
            continue
        parts = []
        pad = max(4,round(span*.011))
        for a,z in zip([0]+cuts,cuts+[h]):
            yy,xx = np.nonzero(ink[a:z])
            if len(xx)<20 or np.ptp(yy)<2*gap: break
            l,r = max(0,int(xx.min())-pad),min(w,int(xx.max())+1+pad)
            t,d = max(a,a+int(yy.min())-pad),min(z,a+int(yy.max())+1+pad)
            parts.append(dict(x=x+l,y=y+t,w=r-l,h=d-t,score=b['score'],split=True))
        candidates.extend(parts if len(parts)==len(cuts)+1 else [b])
    kept = []
    for b in sorted(candidates,key=lambda item:-item['score']):
        if not any(overlap(b,other)>.74 for other in kept):
            kept.append(b)
    return sorted(kept,key=lambda b:(round(b['y']/max(1,gray.shape[0]*.075)),-b['x']))[:100]


def paper(gray,b):
    """Return the outline of a closed light balloon, including holes left by ink."""
    x,y,w,h = coords(b)
    H,W = gray.shape
    margin = round(min(.32*min(H,W),max(w,h)*1.65))
    left,top = max(0,x-margin),max(0,y-margin)
    roi = gray[top:y+h+margin,left:x+w+margin]
    u,v = x-left,y-top
    _, labels, stats, _ = cv2.connectedComponentsWithStats((roi>=205).astype('uint8'),connectivity=4)
    counts = np.bincount(labels[v:v+h,u:u+w].ravel())
    if len(counts)<2: return None
    lab = int(counts[1:].argmax())+1
    a,c,s,t,area = map(int,stats[lab])
    if counts[lab]<w*h*.44 or area>22*w*h or s>max(6*w,h*1.8) or t>max(6*h,w*1.8):
        return None
    if min(a,c)<1 or a+s>=roi.shape[1] or c+t>=roi.shape[0]: return None
    shape = (labels==lab).astype('uint8')
    contour = max(cv2.findContours(shape,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)[0],key=cv2.contourArea)
    cv2.drawContours(shape,[contour],0,1,-1)
    # Restrict to this paragraph's band, then inscribe a rectangle inside the outline.
    y0 = max(c+round(.11*t),v) if t<1.6*h else v
    y1 = min(c+round(.89*t),v+h) if t<1.6*h else v+h
    if w>1.8*h and t<1.6*h:
        y0,y1=c,c+t
    mask = shape[v:v+h,u:u+w]
    # Do not use a broad outline around a diagram as room for a single small label.
    if area>10*w*h and s>3*w and t>1.6*h: return None
    if y1-y0<h*.55:return None
    mid = (y0+y1)//2
    half = round((y1-y0)*.424)
    band = shape[mid-half:mid+half]
    if not len(band) or not band.any(axis=1).all():return None
    start = int(band.argmax(1).max())
    end = int(band.shape[1]-band[:,::-1].argmax(1).max())
    inset = max(3,round((end-start)*.09))
    start,end = start+inset,end-inset
    if end-start<w*.55 or not band[:,start:end].all():return None
    return (left+start,top+mid-half,end-start,2*half),mask


def design(gray,b,room):
    x,y,w,h = coords(b)
    crop = gray[y:y+h,x:x+w]
    span = min(gray.shape)
    med = np.median(crop)
    flat = (np.abs(crop-med)<18).mean()
    dark = bool(med<100)
    banner = dark and w>2.25*h
    risk = ''
    if flat<.39 and (w>.28*span or b['score']<.6):
        risk = '복잡한 그림'
    elif banner and b['score']<.65 and h<.055*span:
        risk = '작은 표제'
    bounds = paper(gray,b) if med>=205 else None
    mask = None
    if bounds:
        (lx,ly,lw,lh),mask = bounds
    else:
        lw = min(gray.shape[1],room)
        lh = h
        lx,ly = min(gray.shape[1]-lw,max(0,x+(w-lw)//2)),y
    if banner:
        role,cap = '표제',min(.04*span,.61*h)
    elif min(w,h)<.038*span and max(w,h)>.065*span:
        role,cap = '주석',.017*span
        if h>w*2.5 and not bounds:
            lw=max(lw,min(round(w*1.24),gray.shape[1]))
            lx=min(gray.shape[1]-lw,max(0,x+(w-lw)//2))
    elif b.get('split') or h>.275*span:
        role,cap = '설명',.021*span
    else:
        role,cap = '대사',.024*span
    return dict(x=lx,y=ly,w=lw,h=lh,cap=max(9,round(cap)),role=role,
                dark=dark,risk=risk,review=b['score']<.63),mask
