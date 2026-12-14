"""Pixel masks, structural line protection and second-pass text proposals."""
import cv2 as cv
import numpy as np
from composition import coords,overlap
from screentone import restore_screen,outside_rules

def recover(boxes,seg,threshold):
    strong=[b for b in boxes if b['score']>=threshold]
    if seg is None:return strong
    span=min(seg.shape)
    # Only rescue near-threshold lines on an otherwise blank detection.
    # Require support from the pixel head across the width of each line.
    if not strong and threshold == .33:
        for b in boxes:
            x,y,w,h=coords(b)
            if not (.28 <= b['score'] < threshold and 2*h < w < 10*h):
                continue
            mask = seg[y:y+h,x:x+w] > .65
            if mask.size and mask.mean() >= .08 and mask.any(0).mean() >= .45:
                strong.append(dict(b, rescuedLine=True))
    # A broad title can contain a second, smaller line dismissed by the detector.
    for b in strong:
        x,y,w,h=coords(b)
        if not b.get('rescuedLine') and w>.30*span and h>.08*span and w>1.55*h:
            b['artCandidate']=True
            for other in boxes:
                u,v,s,t=coords(other)
                if .32*w<s<.95*w and t<h*.45 and y+.57*h<v<y+h and overlap(b,other)>.82:
                    b['sub']=other
                    break
    # Confirm tall proposals using the independent pixel-level text head.
    ink=(seg>.38).astype('uint8')
    zones=cv.morphologyEx(ink,cv.MORPH_CLOSE,np.ones((max(5,round(.018*span)),3),'uint8'))
    for x,y,w,h,area in cv.connectedComponentsWithStats(zones)[2][1:]:
        x,y,w,h=map(int,(x,y,w,h))
        if h<max(4.0*w,.13*span) or w<.012*span or area<.20*w*h:continue
        if np.mean(ink[y:y+h,x:x+w])<.14:continue
        a=max(0,x-round(w*.14));r=min(seg.shape[1],x+w+round(w*.14))
        t=max(0,y-round(w*.12));d=min(seg.shape[0],y+h+round(w*.46))
        proposal=dict(x=a,y=t,w=r-a,h=d-t,score=.28,verticalRescue=True)
        if not any(overlap(proposal,c)>.32 for c in strong):strong.append(proposal)
    return strong

def protect_lines(gray,b):
    x,y,w,h=coords(b)
    pad=max(9,round(min(gray.shape)*.03))
    left,top=max(0,x-pad),max(0,y-pad)
    region=gray[top:y+h+pad,left:x+w+pad]
    ink=(region<155).astype('uint8')
    dim=max(14,round(.046*min(gray.shape)))
    lines=np.zeros_like(ink)
    for kernel in [(1,dim),(dim,1)]:
        lines|=cv.morphologyEx(ink,cv.MORPH_OPEN,np.ones(kernel,'uint8'))
    # Long curved outlines often cross a broad text proposal without any straight run.
    # Protect components continuing beyond it, and outlines enclosing most of the box.
    _,ids,stats,_=cv.connectedComponentsWithStats(ink,connectivity=8)
    u,v=x-left,y-top
    keep=np.zeros(len(stats),np.uint8)
    for k,(a,b0,s,t,area) in enumerate(stats[1:],1):
        if max(s,t)<dim or area<dim:continue
        crosses=(a<u-3 or b0<v-3 or a+s>u+w+3 or b0+t>v+h+3)
        surrounds=s>w*.72 and t>h*.72 and area<.2*s*t
        if crosses or surrounds:keep[k]=1
    lines|=keep[ids]
    lines=cv.dilate(lines,np.ones((3,3),'uint8'))
    return lines[y-top:y-top+h,x-left:x-left+w]>0

def safe_slot(gray,b,fit):
    """Fallback for open panels, not just closed balloons. Stay between vertical rules."""
    x,y,w,h=coords(b)
    u,v,s,t=(fit[k] for k in ('x','y','w','h'))
    if fit['dark'] or h<w or fit.get('decor'):return
    center=x+w//2
    lines=protect_lines(gray,dict(x=u,y=v,w=s,h=t))
    hits=np.where(lines.sum(0)>max(8,.18*t))[0]+u
    left=hits[hits<center];right=hits[hits>center]
    margin=max(3,round(.006*min(gray.shape)))
    a=max(u,int(left.max())+margin) if len(left) else u
    d=min(u+s,int(right.min())-margin) if len(right) else u+s
    if d-a>=max(9,.35*w):
        fit['x']=a;fit['w']=d-a

def decorate(gray,b,fit):
    x,y,w,h=coords(b)
    span=min(gray.shape)
    if b.get('credit'):
        fit.update(role='제작진',dark=True,x=x+1,y=y+1,w=w-2,h=h-2,cap=round(.51*h),review='reference' not in b,risk='')
    elif 'titleRect' in b:
        fit.update(decor='logo',part=b['part'],titleRect=b['titleRect'],role='부제' if b['part']=='subtitle' else '로고',
                   x=x,y=y,w=w,h=h,cap=round(min(.065*span,.7*h)),review='reference' not in b,risk='')
    elif b.get('verticalRescue') or h>max(5*w,.32*span) and b['score']<.65:
        fit.update(decor='side',role='세로 문구',x=x+2,y=y+3,w=w-4,h=h-6,cap=round(min(.042*span,w*.65)),review=True,risk='')
    elif b.get('artCandidate') and fit['risk']=='복잡한 그림':
        fit.update(decor='logo',role='로고',review=True,risk='',cap=round(min(.065*span,.42*h)))
    elif not fit['risk']:
        safe_slot(gray,b,fit)
    if b.get('rescuedLine'):fit['review']=True
    fit['version']=3

def title_source(im,b,recognize):
    x,y,w,h=coords(b)
    sub=b.get('sub')
    if sub:
        u,v,s,t=coords(sub)
        # Titles often have a large emblem beside the main line and a subtitle below.
        top=max(y,v-round(1.7*t));end=min(x+w,u+s+round(t*.35))
        if v>top+10 and end>u+10:
            main=recognize(im[top:v,u:end])
            if main and len(main)>1:return main
    return recognize(im[y:y+h,x:x+w])

def patch_pixels(im,gray,b,seg,fit,paper):
    x,y,w,h=coords(b)
    crop=im[y:y+h,x:x+w]
    g=gray[y:y+h,x:x+w]
    s=seg[y:y+h,x:x+w] if seg is not None else None
    decor=fit.get('decor')
    if b.get('credit'):
        return np.full_like(crop,np.median(crop.reshape(-1,3),axis=0)),np.full((h,w),255,np.uint8)
    # Sample paper, excluding recognized glyphs and their antialiasing.
    radius=max(1,round(min(gray.shape)/540))
    med=np.median(crop.reshape(-1,3),axis=0)
    uniform=np.max(np.abs(crop.astype('int16')-med),axis=2)<18
    flat=uniform.mean()>.49 and not decor
    if s is not None:
        seed=(s>.17).astype('uint8')
    else:
        op=cv.MORPH_BLACKHAT if np.median(g)>128 else cv.MORPH_TOPHAT
        seed=(cv.morphologyEx(g,op,np.ones((13,13),'uint8'))>22).astype('uint8')
    def grow(mask,r):
        return cv.dilate(mask,cv.getStructuringElement(cv.MORPH_ELLIPSE,(2*r+1,2*r+1)))
    if flat:
        band=grow(seed,min(23,max(5,round(min(w,h)*.22))))>0
        bg=uniform & (~band)
        if bg.sum()<w*h*.06:bg=uniform
        base=np.median(crop[bg],axis=0)
        diff=np.max(np.abs(crop.astype('int16')-base),axis=2)
        # Include the white keyline around dark lettering, not just its black core.
        mask=grow(((diff>6)&band).astype('uint8'),radius)
        if 165<base.mean()<248:
            mask|=grow(seed,radius*2)
        if paper is not None:mask[paper==0]=0
        if base.mean()>165:mask[protect_lines(gray,b)]=0
        filled=np.full_like(crop,base)
    else:
        # A constrained repair never touches pixels outside the alpha mask.
        r=max(2,round(min(w,h)*(.105 if decor=='side' else .034)))
        mask=grow(seed,min(13,r))
        if not decor and np.median(g)>150:mask[protect_lines(gray,b)]=0
        if paper is not None:mask[paper==0]=0
        pad=22
        l,t=max(0,x-pad),max(0,y-pad)
        region=im[t:y+h+pad,l:x+w+pad]
        roi=np.s_[y-t:y-t+h,x-l:x-l+w]
        m=np.zeros(region.shape[:2],np.uint8);m[roi]=mask
        if decor=='side':
            # Interpolate along rows so flat fills and horizontal panel rules continue.
            filled=crop.copy()
            initial=mask.copy()
            # Thin exclamation points can trail the network's last positive row.
            last=np.flatnonzero(mask.any(1))
            if len(last):
                for row in range(last[-1]+1,h):
                    core=(g[row]<100).nonzero()[0]
                    core=core[(core>w*.24)&(core<w*.76)]
                    if 0<len(core)<.35*w:mask[row,max(0,core.min()-radius):core.max()+radius+1]=1
            for row in np.flatnonzero(mask.any(1)):
                cols=np.flatnonzero(mask[row])
                a,d=cols[0],cols[-1]
                left=np.median(im[y+row,max(0,x+a-7):max(1,x+a-1)],axis=0)
                right=np.median(im[y+row,min(im.shape[1]-1,x+d+1):x+d+6],axis=0)
                filled[row,a:d+1]=np.linspace(left,right,d-a+3)[1:-1]
                mask[row,a:d+1]=1
            restore_screen(gray,b,mask,filled,initial)
            mask[np.ptp(crop,axis=2)>55]=0
        else:
            filled=cv.inpaint(region,m,4,cv.INPAINT_TELEA)[roi]
    if not decor and np.median(g)>150:
        mask[outside_rules(gray,b)]=0
    return filled,mask*255

def repaint(data):
    from engine import read_image
    import base64
    src=read_image(data['image'])
    mask=read_image(data['retouch'])[:,:,0]
    if src.shape[:2]!=mask.shape or mask.size>12000000 or not mask.any() or mask.all():
        raise ValueError('복원 영역과 주변 여백을 확인하세요.')
    cleaned=cv.inpaint(src,mask,3,cv.INPAINT_TELEA)
    return {'png':'data:image/png;base64,'+base64.b64encode(cv.imencode('.png',cv.cvtColor(cleaned,cv.COLOR_RGB2BGR))[1]).decode()}
