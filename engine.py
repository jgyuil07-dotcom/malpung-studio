"""Offline Japanese comics engine. All coordinates are in original image pixels."""
from pathlib import Path
from functools import lru_cache
from io import BytesIO
import os, base64, re
import numpy as np
from PIL import Image, ImageOps
import cv2
import onnxruntime as ort
import ctranslate2 as ct
import sentencepiece as sp
from language import local_translate, calendar_caption
from composition import design, paragraphs
from ink import recover, patch_pixels, decorate, title_source

MODELS=Path(__file__).resolve().parent/'models'
cv2.setNumThreads(3)
THREADS=min(6,os.cpu_count() or 2)
Image.MAX_IMAGE_PIXELS=50_000_000

def read_image(data):
    raw=base64.b64decode(data.split(',',1)[1],validate=True)
    with Image.open(BytesIO(raw),formats=('PNG','JPEG','WEBP')) as im:
        if im.width*im.height>50_000_000: raise ValueError('이미지 한 장은 5천만 화소까지 지원합니다.')
        return np.asarray(ImageOps.exif_transpose(im).convert('RGB'))

@lru_cache(None)
def session(name,gpu=False):
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=THREADS
    opt.inter_op_num_threads=1
    opt.add_session_config_entry("session.intra_op.allow_spinning","0")
    providers=['CPUExecutionProvider']
    if gpu and 'DmlExecutionProvider' in ort.get_available_providers():
        opt.enable_mem_pattern=False
        providers.insert(0,'DmlExecutionProvider')
    return ort.InferenceSession(str(MODELS/name),opt,providers=providers)

def detect(im, threshold=.33):
    h,w=im.shape[:2]
    scale=1024/max(h,w)
    nw,nh=round(w*scale),round(h*scale)
    t,l=(1024-nh)//2,(1024-nw)//2
    a=np.full((1024,1024,3),114,np.uint8)
    a[t:t+nh,l:l+nw]=cv2.resize(im,(nw,nh),interpolation=cv2.INTER_AREA if scale<1 else cv2.INTER_CUBIC)
    x=np.ascontiguousarray(a.transpose(2,0,1)[None],dtype=np.float32)/255
    name='detect/comic-text-detector.onnx'
    try:
        blocks,mask=session(name,True).run(['blk','seg'],{'images':x})
    except Exception:
        blocks,mask=session(name).run(['blk','seg'],{'images':x})
    b=blocks[0]
    b=b[b[:,4]>.1]
    if not len(b): return [],None
    scores=b[:,4]*np.max(b[:,5:],axis=-1)
    xy=b[:,:4].copy()
    xy[:,:2]-=xy[:,2:]/2
    ids=cv2.dnn.NMSBoxes(xy.tolist(),scores.tolist(),threshold,.4)
    boxes=[]
    for i in np.asarray(ids).flatten()[:100]:
        x,y,bw,bh=xy[i]
        x,y=(x-l)/scale,(y-t)/scale
        p=max(4,min(bw,bh)*.104/scale)
        x1,y1=max(0,round(x-p)),max(0,round(y-p))
        x2,y2=min(w,round(x+bw/scale+p)),min(h,round(y+bh/scale+p))
        if min(x2-x1,y2-y1)<8: continue
        boxes.append(dict(x=x1,y=y1,w=x2-x1,h=y2-y1,score=round(float(scores[i]),3)))
    boxes.sort(key=lambda a:(round(a['y']/max(1,h*.075)),-a['x']))
    seg=cv2.resize(mask[0,0,t:t+nh,l:l+nw],(w,h)) if boxes else None
    return boxes,seg

@lru_cache(None)
def vocabulary():
    return (MODELS/'ocr/vocab.txt').read_text('utf-8').splitlines()
def recognize(crop):
    pic=Image.fromarray(crop).convert('L').convert('RGB').resize((224,224),Image.Resampling.BILINEAR)
    pixels=np.ascontiguousarray(np.asarray(pic).transpose(2,0,1)[None],dtype=np.float32)/127.5-1.
    state=session('ocr/encoder_model_quantized.onnx').run(None,{'pixel_values':pixels})[0]
    dec=session('ocr/decoder_model_quantized.onnx')
    ids=[2,2]
    for _ in range(100):
        logits=dec.run(None,{'input_ids':np.array([ids],dtype=np.int64),'encoder_hidden_states':state})[0]
        token=int(np.argmax(logits[0,-1]))
        if token in (0,2,3): break
        ids.append(token)
        if len(ids)>10 and ids[-4:]==ids[-8:-4]: break
    VOCAB=vocabulary()
    text=''.join(VOCAB[n].replace('##','') for n in ids[2:] if n<len(VOCAB))
    return re.sub(r'\s+','',text).replace('[UNK]','？')

@lru_cache(None)
def mt():
    root=MODELS/'mt'
    tokenizer=sp.SentencePieceProcessor(model_proto=(root/'sentencepiece.bpe.model').read_bytes())
    model=ct.Translator(str(root),device="cpu",compute_type="int8",intra_threads=THREADS,inter_threads=1)
    return tokenizer,model

LANGS={'deu_Latn','fra_Latn','eng_Latn','kor_Hang','jpn_Jpan','zho_Hans','zho_Hant','spa_Latn','tha_Thai','vie_Latn'}

def translate_request(strings,data):
    src,dst=data.get('langs',['jpn_Jpan','kor_Hang'])
    if src not in LANGS or dst not in LANGS:raise ValueError('지원하지 않는 언어입니다.')
    if src==dst:return strings
    if (src,dst)==('jpn_Jpan','kor_Hang'):
        return local_translate(strings,data.get('style',{}),translate)
    return translate(strings,src,dst)

def translate(strings,src_lang='jpn_Jpan',dst_lang='kor_Hang'):
    tok,model=mt()
    pieces=[[src_lang]+tok.encode(s[:600],out_type=str)+['</s>'] for s in strings]
    res=model.translate_batch(pieces,target_prefix=[[dst_lang] for _ in pieces],beam_size=4,
            max_decoding_length=210,repetition_penalty=1.12,no_repeat_ngram_size=4,max_batch_size=8)
    decoded=[tok.decode(r.hypotheses[0][1:]).strip() if s.strip() else '' for r,s in zip(res,strings)]
    # Some unpunctuated narration collapses to a fragment. Retry only severe truncations.
    for i,(src,dst) in enumerate(zip(strings,decoded)):
        if src_lang=='jpn_Jpan' and dst_lang=='kor_Hang' and len(src)>15 and len(dst)<len(src)*.45 and not re.search(r'[。！？!?…]$',src):
            retry=translate([src+'。'])[0]
            if len(retry)>len(dst) and '⁇' not in retry:
                decoded[i]=retry
    return decoded

def clean_patch(im,box,seg=None,full=False,paper_mask=None,fit=None,gray_page=None):
    if fit is not None and not full:
        filled,mask=patch_pixels(im,gray_page,box,seg,fit,paper_mask)
        rgba=cv2.cvtColor(filled,cv2.COLOR_RGB2BGRA)
        rgba[:,:,3]=mask
        return 'data:image/png;base64,'+base64.b64encode(cv2.imencode('.png',rgba)[1]).decode('ascii')
    x,y,bw,bh=(box[k] for k in ('x','y','w','h'))
    pad=max(6,min(24,int(min(bw,bh)*.12)))
    left,top=max(0,x-pad),max(0,y-pad)
    src=im[top:y+bh+pad,left:x+bw+pad]
    roi=np.s_[y-top:y-top+bh,x-left:x-left+bw]
    mask=np.zeros(src.shape[:2],np.uint8)
    mask[roi]=255
    filled=cv2.inpaint(src,mask,4,cv2.INPAINT_TELEA)[roi]
    return 'data:image/png;base64,'+base64.b64encode(cv2.imencode('.png',cv2.cvtColor(filled,cv2.COLOR_RGB2BGRA))[1]).decode('ascii')

def bubble_width(im,x,y,w,h):
    # Grow only into uninterrupted light paper in the middle of a vertical bubble.
    if h<=w*1.7: return w
    band=im[y+h//4:y+3*h//4]
    if np.median(band[:,x:x+w])<210: return w
    limit=int(min(x,im.shape[1]-x-w,2.8*w,h*.65))
    if limit<3:return w
    left=band[:,x-limit:x, :][:,::-1,:]
    right=band[:,x+w:x+w+limit,:]
    ok=(np.minimum(left,right).min(axis=2)>200).mean(axis=0)>.96
    end=int(np.argmin(ok)) if not ok.all() else limit
    return max(w,int((w+2*end)*.87))

def recheck_label(crop,source):
    # Small Latin initials in a parenthetical label often collapse to digits.
    m=re.fullmatch(r'([一-鿿ァ-ヶ]{2,10})[(（](\d{2,4})([ァ-ヶー]{2,8}等?)[)）]',source)
    if not m or crop.shape[1]<4*crop.shape[0]:return source
    prefix,digits,suffix=m.groups()
    start=len(prefix)/(len(prefix)+len(suffix)+1+len(digits)/2)
    reads=[]
    for shift in (0,.016,-.016):
        value=recognize(crop[:,round(crop.shape[1]*(start+shift)):])
        alt=re.fullmatch(r'[(（〈]([A-Z]{2,4})'+re.escape(suffix)+r'[)）〉]',value)
        if alt:
            reads.append(alt[1])
            if reads.count(alt[1])>=2:return prefix+'('+alt[1]+suffix+')'
    return source

def check_page_terms(rows):
    # Require independent evidence from the same page before resolving 入/人.
    if not any('ダンジョン入口'==b['source'] for b in rows):return
    for b in rows:
        if b.get('reference'):continue
        src=b['source']
        fixed=re.sub(r'[クグダ]ンジョン(の?)[人入]口(?=を囲|に繋|に続|へ向)',r'ダンジョン\1入口',src)
        if fixed!=src:
            b['source']=fixed
            b['fit']['review']=True

def analyze(data,report=lambda *a:None,stop=lambda:False):
    if 'texts' in data:
        report(25,'대사 번역 중')
        return {'texts':translate_request(data['texts'][:100],data)}
    if 'retouch' in data:
        from ink import repaint
        return repaint(data)
    if 'warp' in data:
        from masks import warp
        return warp(data['image'],data['warp'])
    im=read_image(data['image'])
    H,W=im.shape[:2]
    seg=None
    report(5,'말풍선과 글자 영역 찾는 중')
    gray=cv2.cvtColor(im,cv2.COLOR_RGB2GRAY)
    if 'manual' in data:
        from masks import repair
        return repair(im,gray,data['manual'])
    if 'refit' in data:
        fits=[]
        for row in data['refit'][:100]:
            if stop():return {}
            x,y,w,h=(round(row[k]) for k in ('x','y','w','h'))
            if min(w,h)<4 or min(x,y)<0 or x+w>W or y+h>H:
                fits.append(None)
                continue
            b=dict(x=x,y=y,w=w,h=h,score=row.get('score',.55),split=row.get('split',False))
            fit=design(gray,b,bubble_width(im,x,y,w,h))[0]
            decorate(gray,b,fit)
            fits.append(fit)
        return {'fits':fits}
    if data.get('box'):
        x,y,bw,bh=(int(data['box'][k]) for k in ('x','y','w','h'))
        if min(bw,bh)<4 or min(x,y)<0 or x+bw>W or y+bh>H: raise ValueError('이미지 안에 영역을 다시 그려 주세요.')
        boxes=[dict(x=x,y=y,w=bw,h=bh,score=1.)]
    else:
        threshold=max(.15,min(.8,float(data.get('threshold',.33))))
        boxes,seg=detect(im,.11)
        if seg is not None: boxes=recover(boxes,seg,threshold)
        from imprint import expand
        boxes=expand(gray,paragraphs(gray,seg,boxes),im,detect)
        if data.get('logoOnly'):
            from composition import overlap
            area=data['logoOnly']
            boxes=[b for b in boxes if b.get('titleRect') and
                   overlap(b['titleRect'],area)>.75]
            if len(boxes)!=2 or {b['part'] for b in boxes}!={'title','subtitle'}:
                return {'boxes':[],'held':0}
    out=[]
    held=0
    for i,b in enumerate(boxes):
        if stop(): return {}
        report(12+int(i/max(1,len(boxes))*62),f'일본어 인식 · {i+1} / {len(boxes)}')
        x,y,bw,bh=[b[k] for k in ('x','y','w','h')]
        fit,mask=design(gray,b,bubble_width(im,x,y,bw,bh))
        decorate(gray,b,fit)
        if not data.get('box') and ((fit['risk'] and data.get('protect',True)) or
          (fit.get('decor')=='logo' and data.get('logo')=='keep')):
            held+=1
            continue
        crop=im[y:y+bh,x:x+bw]
        if fit['dark']:
            crop=255-crop
        if data.get('erase'):source=''
        elif 'reference' in b:source=b['reference']['source']
        elif b.get('part')=='subtitle':source=recognize(im[y:y+bh,x:x+bw])
        elif fit.get('decor')=='logo':source=title_source(im,b,recognize)
        elif b.get('verticalRescue'):
            source=recognize(im[y:min(H,y+bh+round(.08*bw)),x:min(W,x+bw+round(.1*bw))])
            if not re.search(r'[0-9０-９]',source):
                alt=recognize(crop)
                if re.search(r'[0-9０-９]',alt) and len(alt)>=len(source)*.7:source=alt
        else:
            source=recognize(crop)
            revised=recheck_label(crop,source)
            if revised!=source:
                fit['review']=True
                source=revised
        if b.get('verticalRescue') and (len(source)<3 or not re.search('[ぁ-ヿ一-鿿]',source)):
            held+=1
            continue
        if fit['dark'] and all(c in source for c in '年月日') and not calendar_caption(source):
            other=recognize(im[y:y+bh,x:x+bw])
            if calendar_caption(other):source=other
            else:fit['review']=True
        if not source and not data.get('erase'): continue
        patch=clean_patch(im,b,seg,full=bool(data.get('erase')),paper_mask=mask,fit=fit,gray_page=gray)
        out.append({**b,'source':source,'patch':patch,'text':'','fit':fit})
    if not data.get('box'):check_page_terms(out)
    if out and not data.get('erase') and not data.get('ocrOnly') and not stop():
        report(77,'선택한 언어로 번역 중')
        pending=[]
        for b in out:
            if b.get('reference') and data.get('langs',['jpn_Jpan','kor_Hang'])==['jpn_Jpan','kor_Hang']:
                b['text']=b['reference']['text']
            else:pending.append(b)
        if pending:
            for b,text in zip(pending,translate_request([b['source'] for b in pending],data)):
                b['text']=text
    report(98,'글자 배치 준비 중')
    return {'boxes':out,'held':held}
