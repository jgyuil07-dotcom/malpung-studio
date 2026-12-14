"""Constrain erase masks at panel steps and reconstruct staggered screen dots."""
import numpy as np
import cv2 as cv
from composition import coords

def outside_rules(gray,b):
    x,y,w,h=coords(b)
    span=min(gray.shape)
    dim=max(16,round(span*.038))
    pad=dim
    a,t=max(0,x-pad),max(0,y-pad)
    bw=(gray[t:y+h+pad,a:x+w+pad]<196).astype(np.uint8)
    roi=np.s_[y-t:y-t+h,x-a:x-a+w]
    result=np.zeros((h,w),bool)
    for vertical in [True,False]:
        size=(dim,1) if vertical else (1,dim)
        line=cv.morphologyEx(bw,cv.MORPH_OPEN,np.ones(size,np.uint8),borderValue=0)
        line=cv.dilate(line,np.ones((3,3),np.uint8))[roi]
        if not vertical:line=line.T
        # Only extend toward the exterior on scanlines actually crossing a rule.
        edge=max(1,int(line.shape[1]*.30))
        target=result if vertical else result.T
        target[:,:edge]|=np.maximum.accumulate(line[:,:edge][:,::-1],axis=1)[:,::-1]>0
        target[:,-edge:]|=np.maximum.accumulate(line[:,-edge:],axis=1)>0
    return result

def screen_rows(gray,b):
    x,y,w,h=coords(b)
    span=min(gray.shape)
    margin=round(span*.018)
    a,z=x+w+margin,min(gray.shape[1],x+w+round(span*.25))
    if x>gray.shape[1]*.5:a,z=max(0,x-round(span*.25)),x-margin
    if z-a<span*.09:return
    region=gray[y:y+h,a:z]
    _,_,stats,centers=cv.connectedComponentsWithStats((region<145).astype(np.uint8))
    want=(stats[:,4]>=2)&(stats[:,2:4].max(1)<=max(4,span*.0065))&(stats[:,0]>0)&(stats[:,0]+stats[:,2]<z-a)
    pts=centers[want]
    if len(pts)<20:return
    pts=pts[np.argsort(pts[:,1])]
    for row in np.split(pts,np.flatnonzero(np.diff(pts[:,1])>max(1,.0017*span))+1):
        if len(row)<5:continue
        xx=np.sort(row[:,0])+a
        gaps=np.diff(xx)
        p=np.median(gaps)
        if not max(5,.006*span)<p<.04*span:continue
        for group in np.split(xx,np.flatnonzero(abs(gaps-p)>p*.18)+1):
            if len(group)<5:continue
            pitch,origin=np.polyfit(np.arange(len(group)),group,1)
            if np.max(abs(group-(origin+np.arange(len(group))*pitch)))>.08*pitch:continue
            yield np.median(row[:,1]),pitch,origin

def restore_screen(gray,b,mask,filled,initial):
    rows=list(screen_rows(gray,b))
    if len(rows)<4:return
    x,y,w,h=coords(b)
    # Validate both the row spacing and the half-period offset before extending.
    for i,(cy,p,anchor) in enumerate(rows[:-3]):
        candidates=[v for v in rows[i:] if abs(v[1]-p)<p*.04 and v[0]-cy<6*p]
        if len(candidates)<4:continue
        ys,ps,xs=np.array(candidates).T
        step=np.rint((ys-cy)*2/p)
        if len(set(step))<4:continue
        pitch=np.median(ps)
        phase=(xs-anchor)/pitch-step/2
        if np.max(abs(phase-np.rint(phase)))>.14:continue
        anchor+=np.median(phase-np.rint(phase))*pitch
        dy,cy=np.polyfit(step,ys,1)
        if abs(dy-pitch*.5)>.035*pitch or np.max(abs(ys-cy-step*dy))>1:continue
        top=max(0,round(cy-.41*pitch))
        end=min(h,round(ys.max()+3.6*pitch))
        # Stop at a panel boundary or where nearby dots disappear.
        g=gray[y+top:y+end,x:x+w]
        fail=np.flatnonzero((g<135).mean(1)>.82)
        if len(fail):end=top+fail[0]
        if end<=top:continue
        yy,xx=np.mgrid[top:end,x:x+w]
        row=np.rint((yy-cy)/dy)
        dx=(xx-anchor-row*pitch/2+pitch/2)%pitch-pitch/2
        dist=np.hypot(dx,yy-cy-row*dy)
        tone=np.clip((dist-.098*pitch+.5)*255,0,255).astype('uint8')
        # Preserve surviving original dots and unmasked paper. Limit reconstruction to glyphs.
        orig=gray[y+top:y+end,x:x+w]
        _,ids,stats,_=cv.connectedComponentsWithStats((orig<145).astype('uint8'))
        dots=(stats[:,2:4].max(1)<.36*pitch)&(stats[:,4]<.075*pitch*pitch)
        dots[0]=False
        keep=cv.dilate(dots[ids].astype('uint8'),np.ones((3,3),np.uint8))>0
        mask[top:end]=initial[top:end]
        mask[top:end][keep]=0
        filled[top:end]=tone[:,:,None]
        return
