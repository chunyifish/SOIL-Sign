from pathlib import Path
import numpy as np,json,subprocess,os
from scipy.io import wavfile
from scipy.signal import butter,sosfilt
os.chdir(Path(__file__).resolve().parent)
out=Path('../../outputs')
name='SOIL-Sign-TW'
texts=['上課了，還要一個一個點名嗎？','用 SOIL Sign，選好課程，按一下','同學用手機掃碼，不用登入','輸入學號跟姓名，就報到囉！','到課人數，馬上更新','整學期的出席紀錄，還能直接匯出','SOIL Sign，把時間留給教學']
starts=[.50,4.02,7.94,11.46,15.59,18.98,22.90]
sr,music=wavfile.read('../score.wav')
music=music.astype(float)/32768
voice=np.zeros(len(music)); envelope=np.zeros(len(music));clock=np.arange(len(music))/sr
def stamp(t,ass=False):
 n=100 if ass else 1000
 s,fr=divmod(round(t*n),n)
 return ('0:%02d:%02d.%02d' if ass else '00:%02d:%02d,%03d')%(s//60,s%60,fr)
srt=''
ass="""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes
WrapStyle: 2
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Text,Microsoft JhengHei,56,&H00FFFFFF,&H00FFFFFF,&H00152918,&H00000000,-1,0,0,0,100,100,1,0,1,0,0,5,0,0,0,1
Style: Bar,Arial,10,&H21261F0C,&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
""".replace('21261F0C','27272B0A')
for i,(text,start) in enumerate(zip(texts,starts)):
 words=[json.loads(s) for s in Path(f'{i}.jsonl').read_text().splitlines()]
 a=words[0]['offset']/1e7; last=words[-1]; b=(last['duration']+last['offset'])/1e7
 t=start-a
 x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',f'{i}.mp3','-ar',str(sr),'-ac','1','-f','f32le','-']),dtype='<f4').astype(float)
 x=sosfilt(butter(2,85,'highpass',fs=sr,output='sos'),x)
 x=np.tanh(.165*x/np.std(x[int(a*sr):int(b*sr)]))
 j=round(t*sr); length=min(len(x),len(voice)-j)
 voice[j:j+length]+=x[:length]
 stop=start+b-a
 env=np.clip(np.minimum((clock-start+.30)/.25,(stop+.46-clock)/.42),0,1)
 envelope=np.maximum(envelope,env*env*(3-2*env))
 st=start-.10;et=min((i+1)*3.75-.055,stop+.38)
 srt+=f'{i+1}\n{stamp(st)} --> {stamp(et)}\n{text}\n\n'
 timing=stamp(st,True)+','+stamp(et,True)
 w=[768,804,672,722,534,872,716][i];y=984
 path=f'm 12 0 l {w-12} 0 q {w} 0 {w} 12 l {w} 66 q {w} 78 {w-12} 78 l 12 78 q 0 78 0 66 l 0 12 q 0 0 12 0'
 path=f'm 12 0 l {w-12} 0 b {w-5} 0 {w} 5 {w} 12 l {w} 66 b {w} 73 {w-5} 78 {w-12} 78 l 12 78 b 5 78 0 73 0 66 l 0 12 b 0 5 5 0 12 0'
 ass+=f'Dialogue: 0,{timing},Bar,,0,0,0,,{{\\pos({960-w//2},{y-39})\\fad(80,110)\\p1}}{path}\n'
 ass+=f'Dialogue: 1,{timing},Text,,0,0,0,,{{\\pos(960,{y})\\fad(80,110)}}{text}\n'
(out/(name+'.srt')).write_text(srt,encoding='utf-8-sig')
Path('voice.ass').write_text(ass,encoding='utf-8-sig')
def save(filename,x):wavfile.write(filename,sr,(np.clip(x,-.99,.99)*32767).astype('<i2'))
save(out/(name+'-voice.wav'),voice)
mix=music*(.54-.33*envelope[:,None])+voice[:,None]
save('mix.wav',.89*np.tanh(mix*1.19))
print(srt)
