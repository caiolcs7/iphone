# Som sintetizado (sem samples nem serviços externos), sincronizado aos quadros do filme (30 fps).
import numpy as np, wave
SR=48000; DUR=24.2; N=int(SR*DUR); f=lambda fr: fr/30
L=np.zeros(N); R=np.zeros(N)
rng=np.random.default_rng(4)
def add(sig,t,g=1.0,pan=0.0):
    i=int(t*SR); s=sig[:max(0,N-i)]*g
    L[i:i+len(s)]+=s*(1-pan)**.5*1.0; R[i:i+len(s)]+=s*(1+pan)**.5*1.0
def env(n,a,d):
    e=np.ones(n); a=int(a*SR); d=int(d*SR)
    if a: e[:a]=np.linspace(0,1,a)
    e[-d:]*=np.linspace(1,0,d)**2; return e
def tick(g=.25):
    n=int(.03*SR); t=np.arange(n)/SR
    return (np.sin(2*np.pi*3200*t)+.5*rng.standard_normal(n))*np.exp(-t*260)*g
def flip():
    n=int(.09*SR); t=np.arange(n)/SR
    return (np.sin(2*np.pi*1400*t)*np.exp(-t*90)+.4*rng.standard_normal(n)*np.exp(-t*180))*.5
def whoosh(dur,g=.5,up=True):
    n=int(dur*SR); x=rng.standard_normal(n); out=np.zeros(n); y=0
    fc=np.linspace(.02,.25,n) if up else np.linspace(.25,.02,n)
    for i in range(n): y+=fc[i]*(x[i]-y); out[i]=y
    return out*np.sin(np.linspace(0,np.pi,n))**2*g*3
def thud(g=.9):
    n=int(.6*SR); t=np.arange(n)/SR; fr=55+90*np.exp(-t*25)
    return np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-t*7)*g
def chord(freqs,dur,g=.12,a=.02):
    n=int(dur*SR); t=np.arange(n)/SR; s=np.zeros(n)
    for k,fq in enumerate(freqs):
        for h,hg in [(1,1),(2,.35),(3,.12)]: s+=hg*np.sin(2*np.pi*fq*h*t+k)*(1+.003*np.sin(2*np.pi*.3*t))
    return s*env(n,a,dur*.6)*g
# leito: pulso a 128 bpm; para antes do logo
pad=chord([73.4,110,146.8,220],20.0,g=.05,a=.6); add(pad,0)
k=0
while k*60/128 < 19.8: add(thud(.22 if k%2==0 else .12),k*60/128); k+=1
n=N; x=rng.standard_normal(n); y=np.zeros(n); acc=0
for q in range(n): acc+=.004*(x[q]-acc); y[q]=acc
add(y*.9,0)
add(thud(.5),f(138)); add(whoosh(.3,.35),f(136))
add(whoosh(.35,.4,False),f(178)); add(thud(.4),f(180))
add(whoosh(.3,.3),f(250))
for fr in [238,244,249,253,257,260,263,265,267,269]: add(tick(.35),f(fr),pan=-.1)
add(flip(),f(294),1.4); add(thud(.6),f(294))
add(thud(.45),f(330)); add(whoosh(.3,.3),f(442)); add(whoosh(.3,.3),f(532))
add(tick(.6),f(562)); add(flip(),f(565),.8)
add(thud(1.0),f(608)); add(chord([146.8,220,277.2,329.6,440],3.6,g=.09,a=.01),f(608))
add(flip(),f(682),1.2); add(tick(.4),f(682))
add(whoosh(.8,.3),f(180)); add(whoosh(.45,.45),f(200)); add(thud(.7),f(212)); add(whoosh(.4,.3,False),f(222))
mix=np.stack([L,R],1)
# fade de segurança só no último quadro, normaliza para -1.5 dBFS de pico
mix[-int(.05*SR):]*=np.linspace(1,0,int(.05*SR))[:,None]
mix*=10**(-2.8/20)/np.abs(mix).max()
mix=np.tanh(mix*4.5)/np.tanh(4.5)
mix*=10**(-2.8/20)/np.abs(mix).max()
pcm=(mix*32767).astype('<i2')
with wave.open('audio/mix.wav','wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('ok')
