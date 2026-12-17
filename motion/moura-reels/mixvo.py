# Junta a narração (audio/vo) ao som do filme (audio/mix.wav), abaixando a música sob a voz.
import json, wave, numpy as np, soundfile as sf
SR=48000
with wave.open('audio/mix.wav') as w: m=np.frombuffer(w.readframes(w.getnframes()),'<i2').reshape(-1,2).astype(float)/32767
N=len(m); vo=np.zeros(N)
for t,f,_ in json.load(open('audio/vo/lines.json')):
    s,sr=sf.read(f); s=s if s.ndim==1 else s.mean(1)
    s=np.interp(np.arange(0,len(s)*SR/sr)*sr/SR,np.arange(len(s)),s)
    i=int(t*SR); s=s[:N-i]; vo[i:i+len(s)]+=s
vo*=0.95/np.abs(vo).max()
env=np.convolve(np.abs(vo),np.ones(4800)/4800,'same'); env=np.clip(env/env.max()*4,0,1)
env=np.convolve(env,np.ones(9600)/9600,'same')
duck=1-0.6*env
out=m*duck[:,None]*0.8+vo[:,None]*0.9
out=np.tanh(out*1.6)/np.tanh(1.6); out*=10**(-2.0/20)/np.abs(out).max()
with wave.open('audio/mix-vo.wav','wb') as w: w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((out*32767).astype('<i2').tobytes())
print('ok')
