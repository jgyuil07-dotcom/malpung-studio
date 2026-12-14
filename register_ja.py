"""Conservative Japanese ending cues shared by offline MT and cloud translation/review."""
import re, unicodedata

def compact(src):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC',src))

def register(src,style):
    mode=style.get('tone','auto')
    if mode!='auto':return {'formal':'존댓말','casual':'반말'}.get(mode,'')
    s=compact(src).rstrip('。!?…」』.〜~')
    if re.search(r'(?:です|でした|ません|ます|ました|ください|ございます|でしょう|ましょう|ませんでした)(?:か|よね|よ|ね|な)?$',s):return '존댓말'
    if re.search(r'(?:[。!?]|です|ます|ません|ました|ください|ございます|なさる|くださる|いらっしゃ|おっしゃ|いただ|様|さま)',s):return ''
    if re.search(r'(?:だった|ていた|ている|である|てあった)$',s) and '?' not in src and '？' not in src:return '평서체'
    if re.search(r'(?:たい|だよ|だね|だな|だろう?|だぞ|だぜ|じゃん|だって|なの|だよね|てるよ|てるね|てよ|だっけ|だよな|ないよ|ないで|ないね|しよう|行こう|だなあ)$',s):return '반말'
    if '?' in compact(src) and re.search(r'(?:る|く|す|む|う|た|ない|の|いい|どう|何|どこ|誰|なんで|大丈夫|本当)$',s):return '반말'
    return ''

# Only whole, unambiguous patterns. Do not change quoted speech inside a sentence.
def borrowing(src,level):
    s=compact(src)
    m=re.fullmatch(r'(?:(ミーティングルーム|会議室|部屋|車|本|自転車|教室|ホール|レンタカー)(?:の(大きい|小さい|広い|狭い)(?:方|ほう))?を)?(?:賃借し|借り|レンタルし)たい(?:ですか|です|の)?([?!。.]*)',s)
    if not m or not level:return None
    noun,adj,end=m.groups()
    obj=''
    if noun:
        obj={'ミーティングルーム':'회의실을','会議室':'회의실을','部屋':'방을','車':'차를','本':'책을','自転車':'자전거를','教室':'교실을','ホール':'홀을','レンタカー':'렌터카를'}[noun]+' '
        if adj:obj={'大きい':'큰','小さい':'작은','広い':'넓은','狭い':'좁은'}[adj]+' '+obj
    return obj+('빌리고 싶어' if level=='반말' else '빌리고 싶어요')+(end.replace('。','.') or ('?' if s.endswith('か') else ''))

CASUAL=[
 (r'싶(?:으신가요|으십니까|으세요|은가요|어요|습니다|습니까|으시죠|으신지요|나요|으시나요|으십니다)','싶어'),
 (r'하(?:시겠어요|시겠습니까|실래요|실 건가요)','할래'),
 (r'(?:인가요|입니까|이세요|입니다|이에요)','이야'),
 (r'예요','야'),(r'했(?:나요|습니다|습니까|어요)','했어'),
 (r'하고 계세요','하고 있어'),(r'하(?:세요|시나요|나요|십니까)','해'),
 (r'합니다','해'),(r'합니까','해'),(r'할까요','할까'),
 (r'가(?:실래요|시겠어요|시겠습니까)','갈래'),
 (r'가(?:세요|시나요|나요|십니까)','가'),
 (r'갈까요','갈까'),(r'됩니까|됩니다|되나요','돼'),
 (r'(맞|좋|같|않|받|찾)(?:으신가요|으세요|나요|습니까|습니다|아요)',r'\1아'),
 (r'(있|없|먹|읽|했|겠)(?:으신가요|으세요|나요|습니까|습니다|어요)',r'\1어'),
 (r'괜찮(?:으세요|나요|습니까|습니다|아요)','괜찮아'),
 (r'([어아해돼여에와줘봐가야네래게지까나])요',r'\1'),(r'죠','지')]
def adjust(src,out,style):
    level=register(src,style)
    if not level or not out:return out
    # Preserve polite as well as plain desires, even when MT produces a suggestion instead.
    m=re.fullmatch(r'(行き|見|食べ|飲み|買い|帰り|やり|し|聞き|読み|遊び|会い)たい(?:ですか|です|の)?([?!。.]*)',compact(src))
    if m and level in ('존댓말','반말'):
        stem={'行き':'가','見':'보','食べ':'먹','飲み':'마시','買い':'사','帰り':'돌아가','やり':'하','し':'하','聞き':'듣','読み':'읽','遊び':'놀','会い':'만나'}[m[1]]
        return stem+'고 싶어'+('요' if level=='존댓말' else '')+(m[2].replace('。','.') or ('?' if compact(src).endswith('か') else ''))
    direct=borrowing(src,level)
    if direct:return direct
    if level=='평서체':
        return re.sub(r'(있|없|같|않|않았|었|았|했|였|졌|됐|왔|갔|났|렸|켰|웠|섰|썼|봤)습니다(?=[.…!\s]*$)',r'\1다',re.sub(r'입니다(?=[.…!\s]*$)','이다',out))
    if level=='존댓말':
        body,tail=re.fullmatch(r'(.*?)([.。!?！？…~」』”"\s]*)',out,re.S).groups()
        if body.endswith(('요','니다','니까','십시오','시죠','세요')):return out
        if compact(src).rstrip('。!?…').endswith('ましょう') and body.endswith('자'):
            return re.sub(r'(가|오|하|보|먹|읽|쉬|만나|놀|받)자$',lambda m:{'가':'가요','오':'와요','하':'해요','보':'봐요','먹':'먹어요','읽':'읽어요','쉬':'쉬어요','만나':'만나요','놀':'놀아요','받':'받아요'}[m[1]],body)+tail
        if body.endswith(('찮아','싶어','있어','없어','맞아','같아','좋아','했어','겠어','봤어','였어','왔어','졌어','었어','됐어','았어','갈래','할래','할까','볼까','갈까','해','돼')):
            return body+'요'+tail
        return out
    if level!='반말':return out
    # Match sentence endings only. Never strip a final 요 from nouns like 필요 or 중요.
    m=re.fullmatch(r'(.*?)([.。!?！？…~」』”"\s]*)',out,re.S)
    body,end=m.groups()
    for pat,repl in CASUAL:
        fixed,n=re.subn('(?:'+pat+')$',repl,body,count=1)
        if n:
            if fixed.endswith('이야') and len(fixed)>2 and '가'<=fixed[-3]<='힣' and (ord(fixed[-3])-44032)%28==0:
                fixed=fixed[:-2]+'야'
            return fixed+end
    return out
