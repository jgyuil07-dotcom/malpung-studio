"""Local mask tools. Only pixels inside the mask are returned."""
import cv2
import numpy as np
import base64


def repair(im, gray, req):
    points=np.asarray(req['points'][:50000],dtype=np.int32).reshape(-1,2)
    h,w=gray.shape
    if not len(points) or np.any(points<0) or np.any(points>=(w+1,h+1)):
        raise ValueError('그림 안쪽을 선택하세요.')
    mask=np.zeros_like(gray)
    kind=req['shape']
    radius=min(180,max(2,int(req.get('size',24))))
    if kind=='bubble':
        x,y=map(int,points[0])
        fail='밝은 말풍선 안쪽의 빈 곳을 클릭하세요. 윤곽이 열려 있다면 다각형을 사용하세요.'
        if x>=w or y>=h or gray[y,x]<180:raise ValueError(fail)
        surface=(gray>=max(175,int(gray[y,x])-40)).astype('uint8')
        surface=cv2.morphologyEx(surface,cv2.MORPH_OPEN,np.ones((3,3),'uint8'))
        if not surface[y,x]:raise ValueError(fail)
        area,_,_,(a,b,bw,bh)=cv2.floodFill(surface,None,(x,y),2)
        if min(bw,bh)<10 or area>w*h*.32 or min(a,b)<1 or a+bw>=w or b+bh>=h:raise ValueError(fail)
        outline=cv2.findContours((surface==2).astype('uint8'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)[0]
        cv2.drawContours(mask,outline,-1,255,-1)
        mask=cv2.erode(mask,np.ones((3,3),'uint8'))
    elif kind=='brush':
        cv2.polylines(mask,[points],False,255,radius)
        cv2.circle(mask,tuple(points[0]),radius//2,255,-1)
    elif kind=='poly' and len(points)>=3:cv2.fillPoly(mask,[points],255)
    elif kind=='box':cv2.rectangle(mask,tuple(points[0]),tuple(points[-1]),255,-1)
    else:raise ValueError('영역을 지정하세요.')
    x,y,bw,bh=cv2.boundingRect(mask)
    if min(bw,bh)<2:raise ValueError('영역이 너무 작습니다.')
    roi=np.s_[y:y+bh,x:x+bw]
    a=mask[roi]
    action=req['action']
    if action=='repair':
        if bw*bh>12000000:raise ValueError('너무 큰 영역입니다. 나눠서 처리하세요.')
        left,top=max(0,x-12),max(0,y-12)
        pad=np.s_[top:y+bh+12,left:x+bw+12]
        filled=cv2.inpaint(im[pad],mask[pad],3,cv2.INPAINT_TELEA)[y-top:y-top+bh,x-left:x-left+bw]
    elif action=='restore':filled=im[roi]
    else:
        filled=np.empty_like(im[roi])
        filled[:]=list(bytes.fromhex(req['color'].lstrip('#')))
    rgba=cv2.cvtColor(filled,cv2.COLOR_RGB2BGRA)
    rgba[:,:,3]=a
    return dict(x=x,y=y,w=bw,h=bh,patch='data:image/png;base64,'+base64.b64encode(cv2.imencode('.png',rgba)[1]).decode())

def warp(data,points):
    from PIL import Image
    from io import BytesIO
    with Image.open(BytesIO(base64.b64decode(data.split(',',1)[1],validate=True))) as src:
        if src.width*src.height>24000000:raise ValueError('2400만 화소 이하의 그림을 사용하세요.')
        rgba=np.array(src.convert('RGBA'))
    p=np.asarray(points,np.float32).reshape(4,2)
    if not np.isfinite(p).all() or np.max(np.abs(p))>64000 or not cv2.isContourConvex(p) or cv2.contourArea(p,oriented=True)<8:
        raise ValueError('모서리가 교차하거나 영역이 너무 작습니다.')
    x,y=np.floor(p.min(axis=0)).astype(int).tolist()
    w,h=(np.ceil(p.max(axis=0)).astype(int)-[x,y]).tolist()
    if w*h>24000000 or max(w,h)>30000:raise ValueError('변형 범위가 너무 큽니다.')
    ih,iw=rgba.shape[:2]
    src=np.float32([[0,0],[iw,0],[iw,ih],[0,ih]])
    transform=cv2.getPerspectiveTransform(src,p-np.float32([x,y]))
    pic=cv2.warpPerspective(cv2.cvtColor(rgba,cv2.COLOR_RGBA2mRGBA),transform,(w,h))
    bgra=cv2.cvtColor(cv2.cvtColor(pic,cv2.COLOR_mRGBA2RGBA),cv2.COLOR_RGBA2BGRA)
    return dict(x=x,y=y,w=w,h=h,patch='data:image/png;base64,'+base64.b64encode(cv2.imencode('.png',bgra)[1]).decode())
