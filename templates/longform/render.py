from pathlib import Path
import tempfile, json, math
import numpy as np,subprocess as sp,sys
from PIL import Image,ImageFont,ImageDraw,ImageFilter
from functools import lru_cache
root=Path(__file__).resolve().parent
if len(sys.argv)!=4:
 sys.exit('python render.py source.mp4 001.json output.mp4')
src,config,out=sys.argv[1:]
if Path(out).exists():sys.exit('Choose a new output filename')
cfg=json.loads(Path(config).read_text(encoding='utf-8-sig'))
temp=tempfile.TemporaryDirectory()
work=Path(temp.name)
font_path=root/'NotoSansCJK-Bold.ttc'
if not font_path.is_file():
 # Reassemble the original font only in the temporary rendering directory.
 from shutil import copyfileobj
 font_path=work/font_path.name
 with font_path.open('wb') as dest:
  for i in range(1,9):
   with (root/f'{font_path.name}.part{i:02d}').open('rb') as src_part:
    copyfileobj(src_part,dest)
ff=['ffmpeg','-v','error','-nostdin']
def still(t):
 data=sp.check_output(ff+['-ss',str(t),'-i',src,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'])
 return Image.frombytes('RGB',(1920,1080),data)
board=still(cfg['board_frame'])
side=still(cfg['side_frame'])
board.paste(side.crop((1440,0,1920,1080)),(1440,0))
# Replace only the two header strips, including legacy 회 labels.
first=cfg.get('first','한')
winner=cfg.get('winner','한')
kings={'한':'han-king','초':'cho-king'}
if first not in kings or winner not in kings:
 raise ValueError('선수와 승리는 한 또는 초로 지정하세요.')
num=int(cfg.get('num',Path(config).stem))
if not 1<=num<=999999999:raise ValueError('문제 번호를 확인하세요.')
def header(image):
 bg=image.getpixel((1750,180))
 draw=ImageDraw.Draw(image)
 def stamp(name,x):
  with Image.open(root/'pieces'/(name+'.png')) as art:
   badge=art.convert('RGBA').resize((78,78),Image.Resampling.LANCZOS)
   image.paste(badge,(x,50),badge)
 def label(x,value,size,width,color='#fffdf2'):
  while True:
   f=ImageFont.truetype(str(font_path),size,index=1)
   if f.getlength(value)<=width:break
   size-=1
  l,t,r,b=f.getbbox(value)
  xy=(x-l,round(89-(t+b)/2))
  draw.text((xy[0],xy[1]+3),value,font=f,fill='#31534b')
  draw.text(xy,value,font=f,fill=color)
 image.paste(bg,(16,30,488,140))
 image.paste(bg,(1440,30,1910,140))
 stamp('title-piece',48)
 label(139,'박보장기',45,170)
 label(322,f'제{num:03d}문',41,153,'#ffe58e')
 stamp(kings[first],1462)
 label(1552,'선수 /',45,127)
 stamp(kings[winner],1690)
 label(1780,'승리',45,92)
header(board)
(work/'base.yuv').write_bytes(sp.check_output(ff+['-s','1920x1080','-pix_fmt','rgb24','-f','rawvideo','-i','-','-pix_fmt','yuv420p','-f','rawvideo','-'],input=board.tobytes()))
a=np.frombuffer(sp.check_output(ff+['-i',src,'-vn','-af','highpass=f=90,highpass=f=80','-ac','1','-ar','48000','-f','f32le','-']),np.float32)
clips=[];timers=[];samples=0
for part in cfg['clips']:
 if isinstance(part,list):
  x,y=[round(v*48000) for v in part]
  if not 0<=x<y<=len(a) or y-x<1920:raise ValueError(part)
  chunk=a[x:y].copy()
  chunk[:960]*=np.linspace(0,1,960);chunk[-960:]*=np.linspace(1,0,960)
 else:
  if not isinstance(part,int) or not 1<=part<=99:raise ValueError(part)
  timers.append((round(samples/1600),part*30))
  chunk=np.zeros(part*48000)
 clips.append(chunk);samples+=len(chunk)
if len(timers)!=3:raise ValueError('Expected three timers')
voice=np.tanh(np.concatenate(clips+[np.zeros(28800)])*1.65)
for st,d in timers:
 x=np.arange(22560)/48000
 start=(st+d)*1600
 voice[start:start+len(x)]+=.055*np.sin(2*np.pi*784*x)*np.exp(-9*x)*np.minimum(1,200*x)
voice.astype('f').tofile(work/'voice.raw')
frames=round(len(voice)/1600)
def stop(n):return sum(timers[n])/30
q=cfg['question'];c,e=cfg['comment'];h1,b1=cfg['hint1'];h2,b2=cfg['hint2']
if not 0<=q<=timers[0][0]/30<stop(0)<=c<e<=h1<b1<=timers[1][0]/30<stop(1)<=h2<b2<=timers[2][0]/30:
 raise ValueError('Check cue order against output timer frames '+str(timers))
print('Frames',frames,'Timers',timers,flush=True)
G='#ffdc94';C='#fff1ce';B='#411019'
def blank(w=480,h=840):return Image.new('RGBA',(w,h))
@lru_cache(None)
def font(s,serif):return ImageFont.truetype(str(font_path),s,index=1)
def txt(im,x,y,v,s,c=C,serif=False,edge=0):
 d=ImageDraw.Draw(im);f=font(s,serif);l,u,r,b=d.textbbox((0,0),v,font=f)
 assert r-l<441 or len(v)<=2,(v,r-l)
 a=x-(l+r)/2;h=y-(u+b)/2
 d.text((a,h+3),v,font=f,fill='#291415',stroke_width=edge,stroke_fill='#291415')
 d.text((a,h),v,font=f,fill=c,stroke_width=edge,stroke_fill='#193d37')
def shade(im,rad=7):
 a=blank(*im.size);z=Image.new('RGBA',im.size,'#12221d');z.putalpha(im.getchannel('A').filter(ImageFilter.GaussianBlur(rad)).point(lambda x:x*.56));a.alpha_composite(z,(0,6));a.alpha_composite(im);return a
def ruby(im,pts):
 mask=Image.new('L',im.size);ImageDraw.Draw(mask).polygon(pts,255)
 a=np.array(mask.getbbox());x,y,r,b=a
 grad=Image.new('RGB',(1,b-y));grad.putdata([(126-int(62*t),33-int(19*t),38-int(14*t)) for t in np.linspace(0,1,b-y)])
 im.paste(grad.resize((r-x,b-y)),(x,y),mask.crop(tuple(a)))
 d=ImageDraw.Draw(im);d.line(pts+[pts[0]],'#57251d',8,joint='curve');d.line(pts+[pts[0]],G,4,joint='curve')
def badge(n):
 im=blank(480,110)
 p=[(120,52),(143,20),(337,20),(360,52),(337,84),(143,84)]
 ruby(im,p);d=ImageDraw.Draw(im)
 d.line([(128,52),(147,27),(333,27),(352,52),(333,77),(147,77),(128,52)],'#d6a66a',1)
 for x in (148,332):d.polygon([(x-7,52),(x,44),(x+7,52),(x,60)],outline=G,width=2)
 txt(im,240,51,'HINT '+str(n),41,G)
 return im
def panel(n):
 im=blank(480,330)
 ruby(im,[(38,52),(442,52),(453,63),(453,294),(442,305),(38,305),(27,294),(27,63)])
 d=ImageDraw.Draw(im);d.rounded_rectangle((36,61,444,296),9,outline='#d59b5c',width=2)
 for x,sx in [(36,1),(444,-1)]:
  for y,sy in [(61,1),(296,-1)]:
   for r in (40,46,52):
    d.line([(x+sx*r*math.cos(t),y+sy*r*math.sin(t)) for t in np.linspace(0,1.57,45)],'#a76644',1)
   for p in [[(0,30),(16,30),(16,7),(7,7),(7,16),(30,16),(30,0)],[(0,22),(22,22),(22,0)]]:
    d.line([(x+sx*i,y+sy*j) for i,j in p],G,2)
 im.alpha_composite(badge(n))
 if n==1:
  txt(im,240,144,str(cfg['moves'])+'수 만에',62,G);txt(im,240,230,'외통이 나옵니다',49)
 else:
  txt(im,240,143,first+'의 첫 기물은',49);txt(im,240,230,cfg['piece']+'입니다',58,G)
 return shade(im)
def ribbon():
 im=blank(480,214);ruby(im,[(-10,14),(455,14),(427,104),(455,194),(-10,194)])
 d=ImageDraw.Draw(im);d.line([(0,23),(444,23),(416,104),(444,185),(0,185)],'#cc9551',2)
 txt(im,216,52,'고정 댓글',37,G)
 for x in [91,341]:d.line((x-25,52,x+25,52),G,2)
 txt(im,216,103,'‘기물 미리 놓아보기’',41);txt(im,216,155,'직접 풀어보세요',42)
 return shade(im)
def clockbase():
 im=blank(384,384);d=ImageDraw.Draw(im)
 d.ellipse((23,23,361,361),'#173734','#533423',4)
 for r,col,w in [(167,G,4),(161,'#b18754',2),(146,'#526359',13),(129,'#a7895b',2)]:
  d.ellipse((192-r,192-r,192+r,192+r),outline=col,width=w)
 txt(im,192,277,'초',44,G)
 return shade(im)
base=clockbase()
@lru_cache(None)
def numeral(n):
 a=base.copy();txt(a,192,162,str(n),139,G);return a
def timer(j,d):
 im=numeral((d-j+29)//30).copy()
 arc=blank(384,384);a=ImageDraw.Draw(arc)
 end=270-360*j/d
 for r,w,c in [(146,17,'#ed943c'),(146,12,'#ffcb68'),(146,6,'#fff3b3')]:
  a.arc((192-r-w//2,192-r-w//2,192+r+w//2,192+r+w//2),-90,end,c,w)
 for t in [-90,end]:
  x=192+146*math.cos(math.radians(t));y=192+146*math.sin(math.radians(t));a.ellipse((x-7,y-7,x+7,y+7),'#ffec9b')
 glow=Image.new('RGBA',arc.size,'#ff9f26');glow.putalpha(arc.getchannel('A').filter(ImageFilter.GaussianBlur(10)))
 im.alpha_composite(glow);im.alpha_composite(arc);return im
items=[ribbon(),shade(badge(1)),panel(1),shade(badge(2)),panel(2)]
events=[(0,554,c,e,0),(1,35,h1,stop(2),480),(2,35,b1,stop(2),480),(3,380,h2,stop(2),480),(4,380,b2,stop(2),480)]
question=blank()
txt(question,240,487,first+'의 첫 수는',50,C,False,3)
txt(question,240,553,'무엇일까요?',50,C,False,3)
think=blank()
txt(think,240,492,'생각 시간',56,G,False,3)
def frame(i):
 a=blank(960);t=i/30
 if q<=t<stop(0):a.alpha_composite(question)
 for k,y,start,end,x in events:
  if start<=t<end:
   f=min(1,(t-start+1/30)*5,(end-t)*6)
   im=items[k].copy()
   if f<1:im.putalpha(im.getchannel('A').point(lambda v:v*f))
   a.alpha_composite(im,(x,y+round((1-f)*9)))
 for st,d in timers:
  if st<=i<st+d:
   a.alpha_composite(timer(i-st,d),(48,42))
   if st!=timers[0][0]:a.alpha_composite(think)
 return a
graph='[1:v]split[l][r];[l]crop=480:840:0:0[left];[r]crop=480:840:480:0,scale=408:714:flags=lanczos[right];[0:v][left]overlay=0:220:shortest=1[tmp];[tmp][right]overlay=1476:275:shortest=1[v]'
cmd=ff+['-n','-stream_loop','-1','-f','rawvideo','-s','1920x1080','-pixel_format','yuv420p','-r','30','-i',str(work/'base.yuv'),'-f','rawvideo','-s','960x840','-pixel_format','rgba','-r','30','-i','-','-f','f32le','-ar','48000','-ac','1','-i',str(work/'voice.raw'),'-filter_complex',graph,'-map','[v]','-map','2:a','-c:v','libx264','-threads','7','-preset','veryfast','-crf','14','-g','90','-c:a','aac','-b:a','144k','-movflags','+faststart',out]
refresh={0,math.ceil(q*30)}
for _,_,start,end,_ in events:
 for t in (start,end):refresh.update(range(round(t*30)-8,round(t*30)+10))
for st,d in timers:refresh.update(range(st,st+d+1))
with sp.Popen(cmd,stdin=sp.PIPE) as p:
 for i in range(frames):
  if i in refresh:buf=frame(i).tobytes()
  p.stdin.write(buf)
if p.returncode:sys.exit(p.returncode)
temp.cleanup()
