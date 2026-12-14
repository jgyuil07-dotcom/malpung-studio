"""Split inset lines and reversed footer typography before OCR."""
from pathlib import Path
import json, base64
import cv2 as cv
import numpy as np
from composition import coords, overlap

def runs(values,gap=1):
    ix=np.flatnonzero(values)
    if ix.size:
        for group in np.split(ix,np.where(np.diff(ix)>gap)[0]+1):
            yield int(group[0]),int(group[-1])+1

def footer(gray):
    H,W=gray.shape
    span=min(H,W)
    start=int(.82*H)
    dark=gray[start:]<65
    for i,j in runs(dark.mean(1)>.37,3):
        h=j-i
        if not max(12,.017*span)<=h<=.074*span:continue
        for a,z in runs(dark[i:j].mean(0)>.52,round(.7*h)):
            if z-a<.47*W:continue
            boundaries=np.flatnonzero(dark[i:j,a:z].mean(0)>.94)
            if not len(boundaries):continue
            a,z=a+int(boundaries[0]),a+int(boundaries[-1])+1
            top=start+i
            edge=max(1,round(.07*h))
            region=gray[top+edge:top+h-edge,a+edge:z-edge]
            if (region<60).mean()<.62:continue
            groups=[]
            for lo,hi in runs((region>135).any(0),round(.8*h)):
                if hi-lo<h:continue
                if not .045<(region[:,lo:hi]>155).mean()<.52:continue
                groups.append(dict(x=a+edge+lo-1,y=top+1,w=hi-lo+2,h=h-2,score=.42,credit=True))
            if 2<=len(groups)<=6:
                yield groups

def fingerprint(gray,b):
    x,y,w,h=coords(b)
    part=gray[y:y+h,x:x+w]
    return cv.resize(part,(64,14),interpolation=cv.INTER_AREA)

def compare(gray,b,ref):
    target=np.frombuffer(base64.b64decode(ref['print']),np.uint8).reshape(14,64)
    sample=fingerprint(gray,b)
    # Detector padding on short subtitles can shift by several pixels at screen size.
    scores=[]
    for width,height in ([(64,14),(65,15),(66,15),(63,13)] if ref['field']=='subtitle' else [(64,14)]):
        scaled=cv.resize(sample,(width,height))
        padded=cv.copyMakeBorder(scaled,2,2,4,4,cv.BORDER_REPLICATE)
        scores.append(float(cv.matchTemplate(padded,target,cv.TM_CCOEFF_NORMED).max()))
    return max(scores)

def label(gray,b,field,refs):
    for ref in refs:
        if ref['field']!=field or abs(b['w']/b['h']/ref['aspect']-1)>.12:continue
        score=compare(gray,b,ref)
        if score>=ref['threshold']:
            b['reference']=dict(source=ref['ja'],text=ref['ko'],match=round(score,3))
            return

def locate(gray,b,ref):
    """Fit a registered line within the proposed panel, independent of OCR boxes."""
    x,y,w,h=coords(b)
    sub=ref['field']=='subtitle'
    ratio=ref.get('relativeWidth',1.)
    a=max(0,x-round(.15*w))
    t=max(0,y+round((.52 if sub else -.20)*h))
    region=gray[t:y+round(1.20*h),a:x+w+round(.15*w)]
    target=np.frombuffer(base64.b64decode(ref['print']),np.uint8).reshape(14,64)
    best=None
    threshold=ref['threshold']
    for i in range(90,114):
        width=w*ratio*i/100
        height=width/ref['aspect']
        sx,sy=64/width,14/height
        if region.shape[1]<width or region.shape[0]<height:continue
        sample=cv.resize(region,None,fx=sx,fy=sy,interpolation=cv.INTER_AREA)
        score,loc=cv.minMaxLoc(cv.matchTemplate(sample,target,cv.TM_CCOEFF_NORMED))[1::2]
        if score<threshold:continue
        u,v=round(a+loc[0]/sx),round(t+loc[1]/sy)
        if sub and not y+.55*h<v<y+.89*h:continue
        if not sub and (abs(v-y)>.18*h or abs(u-x)>.16*w):continue
        row=dict(x=u,y=v,w=min(gray.shape[1]-u,round(width)),h=min(gray.shape[0]-v,round(height)),score=score)
        if overlap(row,b)<.80:continue
        threshold=score
        row['reference']=dict(source=ref['ja'],text=ref['ko'],match=round(score,3))
        best=row
    return best

def inset(im,b,detect):
    """Run the detector on a second scale for unknown logos with an inset line."""
    x,y,w,h=coords(b)
    pad=round(.30*w)
    a,t=max(0,x-pad),max(0,y-pad)
    candidates=detect(im[t:y+h+pad,a:x+w+pad].copy(),.11)[0]
    for other in sorted(candidates,key=lambda box:-box['score']):
        other.update(x=other['x']+a,y=other['y']+t)
        u,v,s,r=coords(other)
        if .36*w<s<.94*w and .08*h<r<.4*h and y+.57*h<v<y+.89*h and overlap(b,other)>.9:
            return other

def caption_space(gray,group,sub):
    # Keep both lines of a paired label above a nearby panel edge, including the outline.
    x,y,w,h=coords(group)
    bottom=y+h
    margin=max(2,round(.002*min(gray.shape)))
    wanted=min(round(gray.shape[1]*.045),round(h*.42))
    first=sub['y']+sub['h']+margin
    region=gray[first:bottom+wanted+margin,x:x+w]
    if region.size==0:return
    length=max(16,round(w*.09))
    rules=cv.morphologyEx((region<185).astype(np.uint8),cv.MORPH_OPEN,np.ones((1,length),np.uint8),borderValue=0)
    hits=np.flatnonzero(rules.any(axis=1))
    if not len(hits):return
    limit=first+int(hits[0])-margin
    if limit-first>=14:
        group['captionTop']=max(first,limit-wanted)
        group['captionHeight']=limit-group['captionTop']

def expand(gray,boxes,im=None,detect=None):
    source = Path(__file__).with_name('title_refs.json')
    refs = json.loads(source.read_text('utf8')) if source.is_file() else []
    for b in boxes:
        if not b.get('artCandidate'):continue
        # A weak or missing subtitle must never disable title matching.
        for ref in refs:
            if ref['field']!='title':continue
            main=locate(gray,b,ref)
            if not main:continue
            b['reference']=main['reference']
            for lower in refs:
                if lower.get('parent')!=ref['ja']:continue
                sub=locate(gray,b,lower)
                if sub and abs(sub['y']-main['y']-main['h'])<b['h']*.10:
                    b['sub']=sub
                    break
            break
        if not b.get('sub') and detect is not None:
            sub=inset(im,b,detect)
            if sub:b['sub']=sub
    result=[]
    titles=[b for b in boxes if b.get('artCandidate') and b.get('sub')]
    for b in boxes:
        if any(t is not b and overlap(t['sub'],b)>.7 and b['h']<t['h']*.5 for t in titles):continue
        result.append(b)
        if b not in titles:continue
        sub=dict(b['sub'])
        if sub['y']<=b['y'] or sub['y']+sub['h']>b['y']+1.15*b['h']:continue
        group={k:b[k] for k in ('x','y','w','h')}
        caption_space(gray,group,sub)
        b.update(titleRect=group,part='title')
        # Keep the caption's own source rectangle for re-reading and masking.
        b['h']=sub['y']-b['y']
        sub.update(titleRect=group,part='subtitle')
        if 'reference' not in b:label(gray,b,'title',refs)
        if 'reference' not in sub:label(gray,sub,'subtitle',refs)
        result.append(sub)
    for group in footer(gray):
        for box in group:label(gray,box,'credit',refs)
        result=[b for b in result if not any(overlap(b,c)>.42 and b['h']<2.4*c['h'] for c in group)]
        result.extend(group)
    return result
