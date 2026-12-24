"""Offline README animation. Run from repository root with NODE_PATH set to the Remotion install."""
import json, subprocess, sys
from pathlib import Path
import cv2 as cv
import numpy as np
from PIL import Image, ImageFont, ImageDraw

ROOT = Path(__file__).resolve().parent
curve = np.array(json.loads(subprocess.check_output(['node', ROOT/'timing.cjs'])))
W, H = 768, 480
ink, yellow = (21,21,24), (255,250,0)
S = 2560/W
SIZE = (2560,1600)
font = ImageFont.truetype('msyhbd.ttc', 48)
def units(v):
    return round(v*S)
cv.setNumThreads(5)

def ease(t, start, end, elastic=False):
    p = max(0, min(60, (t-start)*60/(end-start)))
    i = min(59, int(p))
    return ((1-(p-i))*curve[i]+(p-i)*curve[i+1])[int(elastic)]

def shot(t, keys, elastic=False):
    prev = keys[0]
    for key in keys[1:]:
        if t < key[0]:
            a,b = np.array(prev[1:]),np.array(key[1:])
            return a+(b-a)*ease(t,prev[0],key[0],elastic)
        prev = key
    return np.array(prev[1:])

def source(lang, key):
    frame = cv.imread(f'reports/v32-hd/{lang}-{key}.png')
    assert frame.shape[:2] == (2600,4160)
    return cv.cvtColor(frame,cv.COLOR_BGR2RGB)

def palette(frames, path):
    # Precompute to avoid buffering the entire 2K stream for palettegen.
    samples = [cv.resize(f,(960,600),interpolation=cv.INTER_AREA) for f in frames]
    sheet = np.vstack(samples)
    sheet[:30,:100] = yellow
    sheet[:30,100:200] = ink
    cv.imwrite(str(path.with_suffix('.png')), cv.cvtColor(sheet,cv.COLOR_RGB2BGR))
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(path.with_suffix('.png')),
                    '-vf','palettegen=max_colors=128',str(path)],check=True)

def focus(img, box, alpha):
    left,top,right,bottom=box
    x,y=max(0,left-42),max(0,top-42)
    roi=img[y:bottom+43,x:right+43]
    a,b=(left-x,top-y),(right-x,bottom-y)
    mask=np.zeros(roi.shape[:2],np.uint8)
    cv.rectangle(mask,a,b,255,14)
    blur=cv.GaussianBlur(mask,(55,55),10)
    soft=cv.multiply(roi,cv.cvtColor(255-(blur//4),cv.COLOR_GRAY2RGB),scale=1/255)
    cv.rectangle(soft,a,b,yellow,5,cv.LINE_AA)
    cv.addWeighted(roi,1-alpha,soft,alpha,0,dst=roi)

def render(lang, name):
    en = lang == 'en'
    def loc(c,e): return e if en else c
    full = (1,0,0)
    # Camera keys specify zoom and the top left corner in source pixels.
    folder = (8,loc(67,74),110,26)
    add = loc((530,49,52,23),(499,49,63,23))
    field = (217,221,334,22)
    search = (139,44,loc(237,184),23)
    title = (140,225,115,23)
    def cue(start,end,rect,cn,eng,click=True):
        return start,end,rect,loc(cn,eng),click
    if name == '1':
        length = 4.2
        cuts = [(0,'list'),(1.25,'folders'),(2.88,'empty')]
        cam = [(0,*full),(.84,1.56,0,0),(1.35,1.56,0,0),(2.38,1.52,228,0),(2.88,1.52,228,0),(3.65,1.52,131,82)]
        path = [(0,238,163),(.87,76,folder[1]+14),(1.4,76,folder[1]+14),(2.45,loc(562,538),64),(3,loc(562,538),64)]
        cues = [cue(.23,1.25,folder,'目录管理','Folders'),cue(1.96,2.88,add,'添加目录','Add Folder')]
    elif name == '2':
        length = 3.6
        cuts = [(0,'empty'),(1.88,'filled')]
        cam = [(0,1.1,35,20),(.98,1.6,144,90),(2.98,1.6,144,90),(3.6,1.46,121,75)]
        path = [(0,543,307),(.96,259,234),(1.5,259,234),(2.2,371,238)]
        cues = [cue(.56,1.32,field,'上一级目录','Parent folder'),cue(1.34,2.94,field,'Ctrl + V    D:\\Audio','Ctrl + V    D:\\Audio',False)]
    elif name == '3':
        length = 4.4
        cuts = [(0,'filled'),(2.48,'added')]
        cam = [(0,1.35,98,65),(.78,1.6,135,84),(1.22,1.6,135,84),(2,1.59,174,92),(2.34,1.59,174,92),(3.18,1.26,65,32)]
        path = [(0,354,228),(.62,234,265),(1.18,234,265),(2,528,302),(2.32,528,302)]
        cues = [cue(.12,1.25,(214,251,loc(105,162),20),'保留勾选','Keep checked',False),cue(1.65,2.32,(loc(495,484),288,loc(56,67),23),'添加目录','Add Folder'),cue(2.96,4.36,(142,134,111,125),'已入库','Added',False)]
    elif name == '4':
        length = 4.6
        cuts = [(0,'gallery'),(1.48,'result'),(3.06,'details')]
        cam = [(0,*full),(.85,1.55,62,0),(1.62,1.55,62,0),(2.44,1.55,60,70),(2.88,1.55,60,70),(3.85,1.12,82,25)]
        path = [(0,391,169),(.79,223,55),(1.62,223,55),(2.54,210,239),(3.06,210,239)]
        cues = [cue(.32,1.1,search,'搜索','Search'),cue(1.1,1.97,search,'RJ900000001','RJ900000001',False),cue(2.16,3.06,title,'点击标题','Click title')]
    elif name == '5':
        length = 5
        cuts = [(0,'album'),(1.1,'tracks'),(2.48,'playing'),(3.96,'dock')]
        cam = [(0,1.07,49,30),(.7,1.47,245,153),(1,1.47,245,153),(1.97,1.3,27,0),(2.56,1.3,27,0),(3.51,1.33,186,0),(3.85,1.33,186,0),(4.68,1.04,25,18)]
        path = [(0,570,317),(.7,740,459),(1.08,740,459),(2.07,176,110),(2.68,176,110),(3.57,645,53),(3.96,645,53)]
        cues = [cue(.19,1.1,(716,451,40,23),'播放','Play'),cue(1.69,2.48,(68,98,295,22),'选择音轨','Select track'),cue(3.18,3.96,(630,41,27,23),'收起','Minimize'),cue(4.37,4.98,(131,400,142,46),'继续播放','Still playing',False)]
    else:
        length = 9.6
        cuts = [(0,'added'),(1.24,'gallery'),(3.55,'rain'),(5.17,'pin'),(6.98,'pinned'),(8.38,'next')]
        cam = [(0,*full),(.74,1.34,192,0),(1.82,1.34,192,0),(2.84,1.48,51,0),(3.55,1.48,51,0),(4.52,1.29,56,23),(5,1.29,56,23),(6.11,1.42,227,0),(6.93,1.42,227,0),(7.76,*full)]
        path = [(0,480,162),(.86,730,57),(1.7,730,57),(2.86,204,55),(3.7,204,55),(4.68,193,239),(5.23,193,239),(6.39,717,18),(6.98,717,18)]
        cues = [cue(.35,1.24,loc((699,44,57,22),(690,44,66,22)),'画廊','Gallery'),cue(2.43,3.55,search,'搜索  雨音','Search  雨音'),cue(4.24,5.17,title,'详情','Details'),cue(5.94,6.98,(686,5,48,23),'固定分屏','Pin panel'),cue(7.81,9.26,(265,loc(163,223),120,91),'↓   下一部','↓   Next work',False)]
    frames = [source(lang,key) for _,key in cuts]
    pal = Path(f'reports/v32-hd/{lang}-{name}.bmp')
    palette(frames,pal)
    out = ROOT/lang/f'{name}.gif'
    out.parent.mkdir(exist_ok=True)
    cmd = ['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgb24','-video_size','2560x1600',
           '-framerate','60','-i','-','-i',str(pal),'-filter_complex',
           '[0:v]fps=25[v];[v][1:v]paletteuse=dither=none:diff_mode=rectangle','-loop','0',str(out)]
    proc = subprocess.Popen(cmd,stdin=subprocess.PIPE)
    for f in range(round(length*60)):
        t=f/60
        z,x,y = shot(t,cam)
        assert 1<=z<=1.6 and x+W/z<=W+.01 and y+H/z<=H+.01
        idx=max(i for i,c in enumerate(cuts) if c[0]<=t)
        scale=z*SIZE[0]/frames[idx].shape[1]
        transform=np.float32([[scale,0,-x*z*S],[0,scale,-y*z*S]])
        def project(frame):
            return cv.warpAffine(frame,transform,SIZE,flags=cv.INTER_CUBIC,borderMode=cv.BORDER_REPLICATE)
        img=project(frames[idx])
        if idx:
            start=cuts[idx][0]
            a=ease(t,start,start+(.38 if name=='browse' else .19))
            if a<1: cv.addWeighted(project(frames[idx-1]),1-a,img,a,0,dst=img)
        for start,end,(lx,ly,w,h),label,click in cues:
            if not start<=t<end: continue
            alpha=min(ease(t,start,start+.18),1-ease(t,end-.1,end))
            left,top,right,bottom=map(units,[(lx-x)*z,(ly-y)*z,(lx+w-x)*z,(ly+h-y)*z])
            focus(img,(left-7,top-7,right+7,bottom+7),alpha)
            count = name=='3' and start>2
            tw=round(font.getlength(label))+units(24+30*count)
            th=units(31)
            tx=max(30,min(SIZE[0]-tw-30,(left+right-tw)//2))
            if name=='2': tx=right-tw
            above=ly>=75 and name!='2' and not (name=='3' and start<1)
            ty=top-th-42 if above else bottom+42
            ty+=units(6*(1-ease(t,start,start+.32,True)))
            tag=Image.new('RGB',(tw,th),ink)
            draw=ImageDraw.Draw(tag)
            draw.rectangle((0,0,9,th-1),fill=yellow)
            draw.text((42,th//2-3),label,font=font,anchor='lm',fill='white')
            if count:
                dy=round(th*ease(t,start+.12,start+.46))
                for n in range(2):
                    draw.text((tw-102,th//2-3+th*n-dy),'+'+str(n),font=font,anchor='lm',fill=yellow)
            roi=img[ty:ty+th,tx:tx+tw]
            cv.addWeighted(roi,1-alpha,np.asarray(tag),alpha,0,dst=roi)
            if click and t>end-.22:
                u=ease(t,end-.22,end)
                px,py=shot(t,path,True)
                cv.circle(img,(round((px-x)*z*S),round((py-y)*z*S)),round((4+13*u)*S),yellow,5,cv.LINE_AA)
        if t<path[-1][0]:
            px,py=shot(t,path,True)
            py=min(py,y+(H-27)/z)
            arrow=np.float32([[0,0],[2,22],[7,16],[12,24],[16,22],[11,14],[19,14]])+np.float32([(px-x)*z,(py-y)*z])
            arrow=np.int32(arrow*S)
            cv.polylines(img,[arrow],True,(255,255,255),9,cv.LINE_AA)
            cv.fillPoly(img,[arrow],ink,cv.LINE_AA)
        if t>length-.2:
            a=ease(t,length-.2,length)
            img=cv.addWeighted(img,1-a,first,a,0)
        if f==0: first=img.copy()
        proc.stdin.write(img.tobytes())
    proc.stdin.close()
    assert proc.wait()==0
    print(out, out.stat().st_size,flush=True)

if __name__=='__main__':
    for lang in ['zh-CN','en']:
        for name in sys.argv[1:] or ['1','2','3','4','5','browse']:
            render(lang,name)
