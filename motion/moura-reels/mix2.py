# Mix final: música (ElevenLabs) baixa + efeitos discretos + voz (falas inteiras), música abaixa sob a voz.
import numpy as np, soundfile as sf, wave
SR=48000; DUR=24.2; N=int(SR*DUR)
def load(f):
    s,sr=sf.read(f); s=s if s.ndim==1 else s.mean(1)
    return np.interp(np.arange(0,int(len(s)*SR/sr))*sr/SR,np.arange(len(s)),s)
mus=load('audio/el2/music.mp3')[:N]; mus=np.pad(mus,(0,N-len(mus)))
fade=int(1.2*SR); mus[-fade:]*=np.linspace(1,0,fade)
with wave.open('audio/mix.wav') as w: sfx=np.frombuffer(w.readframes(w.getnframes()),'<i2').reshape(-1,2).mean(1)/32767
sfx=np.pad(sfx[:N],(0,max(0,N-len(sfx))))
vo=np.zeros(N)
starts=[0.30,4.70,7.20,9.00,11.40,15.00,18.30,21.25]
for i,t in enumerate(starts,1):
    s=load(f'audio/el2/linha{i:02d}.wav'); j=int(t*SR); s=s[:N-j]; vo[j:j+len(s)]+=s
vo*=0.9/np.abs(vo).max()
env=np.convolve(np.abs(vo),np.ones(2400)/2400,'same'); env=np.clip(env/np.percentile(env[env>0.001],90),0,1)
env=np.convolve(env,np.ones(14400)/14400,'same')
mus*=0.22/np.abs(mus).max()*(1-0.55*env)
sfx*=0.12*(1-0.5*env)
out=mus+sfx+vo*0.85
out*=10**(-3/20)/np.abs(out).max()
st=np.stack([out,out],1)
with wave.open('audio/mix-final.wav','wb') as w: w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((st*32767).astype('<i2').tobytes())
print('ok')
