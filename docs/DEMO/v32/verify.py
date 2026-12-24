from pathlib import Path
import re
from PIL import Image, ImageSequence
import numpy as np
for lang,file in [('zh-CN','README.zh-CN.md'),('en','README.md')]:
    links=re.findall(r'\(([^()]+\.gif)\)',Path(file).read_text(encoding='utf8'))
    assert len(links)==12
    for j,n in zip(['1','2','3','4','5','browse'],[105,90,110,115,125,240]):
        p=f'docs/DEMO/v32/{lang}/{j}.gif'
        assert links.count(p)==2
        a=Image.open(p)
        assert a.info['loop']==0 and a.size==(2560,1600)
        changes=[]
        for i,frame in enumerate(ImageSequence.Iterator(a)):
            assert frame.info['duration']==40
            frame.load()
            data=np.asarray(frame.resize((640,400),Image.Resampling.NEAREST).convert('RGB'))
            if i: changes.append(np.any(data!=prev))
            prev=data
        assert i+1==n and sum(changes)>n*.4
        if j=='browse':
            for sec in [1.24,3.55,5.17,6.98,8.38]:
                assert sum(changes[round(sec*25):round(sec*25)+10])>=7
        print(lang,j,n,n*40,Path(p).stat().st_size,sum(changes))
