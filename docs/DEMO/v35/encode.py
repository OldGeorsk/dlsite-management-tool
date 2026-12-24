from pathlib import Path
import subprocess
for lang in ('zh-CN','en'):
    for name in ('1','2','3','4','5','browse'):
        src = Path('docs/DEMO/v32') / lang / (name + '.gif')
        dest = Path(__file__).parent / lang / (name + '.avif')
        subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(src),
            '-vf','scale=800:500:flags=lanczos','-pix_fmt','yuv420p',
            '-c:v','libaom-av1','-cpu-used','6','-threads','6','-row-mt','1',
            '-crf','36','-b:v','0','-loop','0',str(dest)],check=True)
        print(dest.name,dest.stat().st_size,flush=True)
