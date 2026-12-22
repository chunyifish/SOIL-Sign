"""Original instrumental score, 128 bpm, 14 bars, 48k stereo."""
import numpy as np
from scipy.signal import butter,sosfilt
from scipy.io.wavfile import write
from pathlib import Path
np.random.seed(317)
sr=48000;beat=60/128;end=56*beat
track=np.zeros((int(end*sr),2))
def seq(d):return np.arange(round(d*sr))/sr
def mix(t,x,g,pan=0):
 j=int(sr*t);v=x[:len(track)-j]*g
 track[j:j+len(v)]+=v[:,None]*np.sqrt([1-pan,1+pan])
def note(t,n,vol=.11,pan=0,kind='key',d=1.55):
 u=seq(d);f=440*2**((n-69)/12);p=2*np.pi*f*u
 if kind=='key':
  x=(np.sin(p+.75*np.sin(2*p)*np.exp(-u*10))+.37*np.sin(2.003*p)*np.exp(-u*4)+.12*np.sin(3.99*p)*np.exp(-u*7))*np.exp(-3.7*u)
  x*=1-np.exp(-u*650)
 elif kind=='bass':
  x=(np.sin(p)+.26*np.sin(2*p)+.06*np.sin(3*p))*np.exp(-1.9*u)*(1-np.exp(-u*38))
 else:
  x=(np.sin(p)+np.sin(p*1.003)+.3*np.sin(2*p))*.55*np.sin(np.pi*u/d)**1.6
 mix(t,x*np.minimum(1,(d-u)*25),vol,pan)
def air(d,hz):
 a=sosfilt(butter(2,hz,fs=sr,btype='bandpass',output='sos'),np.random.randn(len(seq(d))))
 return a/max(np.abs(a))
chords=[(38,[54,57,61,64]),(33,[52,57,59,61]),(35,[54,57,61,62]),(31,[50,54,57,59]),(38,[54,57,61,64]),(33,[52,57,59,61]),(31,[50,54,57,59])]
for i,(bass,ch) in enumerate(chords):
 t=8*i*beat
 for j,n in enumerate(ch):note(t+.006*j,n,.057,(-1)**j*.48,'pad',3.7)
 for j in range(16 if i<6 else 8):
  k=[0,2,1,3,2,1,3,1][j%8];n=ch[k]+(12 if j%4 in (1,3) else 0)
  if j%8!=7:note(t+beat*(j*.5+.024*(j%2)),n,(.096 if j%4==0 else .057),.52*np.sin(j*3.7))
 for j in ([0,4] if i in (0,6) else [0,1.5,3,4,5.5,7]):
  note(t+j*beat,bass+(7 if j==7 else 0),.145,0,'bass',.83)
for j in range(8,49):
 if j in [22,23,28,29,47]:continue
 u=seq(.34)
 if j%2==0 or 32<=j<40:
  mix(j*beat,np.sin(2*np.pi*(53*u+2.25*(1-np.exp(-43*u))))*np.exp(-16*u),.29)
 if j%2==1:
  mix(j*beat,air(.18,[1000,6900])*np.exp(-seq(.18)*26),.15,.1)
 mix((j+.5)*beat,air(.13,[6900,13300])*np.exp(-seq(.13)*36),.075,(-1)**j*.41)
for j,n in [(1,81),(2.5,78),(4,76),(6,73),(10,76),(11.5,73),(13,71),(16,74),(18,78),(20,81),(24,79),(25.5,76),(28.66,78),(29,83),(32,81),(33.5,78),(35,76),(36,73),(38,76),(40,76),(41.5,73),(44,71),(46,69),(48,74),(49.5,78),(51,81),(52,86)]:
 note(j*beat,n,.09 if j!=29 else .155,.12)
for delay,g in [(.234,.16),(.351,.11),(.703,.081),(.94,.045)]:
 n=round(sr*delay);track[n:]+=track[:-n,::-1]*g
for j in [3.75,7.5,11.25,15,18.75,22.5]:
 u=seq(.76);mix(j-.44,air(.76,[240,3700])*np.exp(-((u-.37)/.156)**2),.106)
for j in [6.638,11.64,12.17,13.381]:
 u=seq(.079);mix(j,(air(.079,[1000,5000])+.47*np.sin(3350*u))*np.exp(-91*u),.22)
for j,n in [(10.75,90),(10.83,93),(13.45,86),(13.56,93)]:
 note(j,n,.094)
for i in range(7):note(15+(i+1)*3.75/9,[74,76,78,81,83,85,86][i],.04,.2)
t=seq(end)
track*=np.minimum(1,np.maximum(0,(end-t)/1.35))[:,None]
track=np.tanh(track*1.7)
write(Path(__file__).with_name('score.wav'),sr,(track/np.max(abs(track))*29500).astype('int16'))
