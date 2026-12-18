// Nó do assistente: um tubo contínuo que dá 4 laços entrelaçados, em cromo com reflexos coloridos.
import { WebGLRenderer, Scene, PerspectiveCamera, Curve, Vector3, TubeGeometry, MeshPhysicalMaterial, Mesh, PMREMGenerator,
  BoxGeometry, MeshBasicMaterial, BackSide, Color, ACESFilmicToneMapping, SRGBColorSpace, PlaneGeometry, DoubleSide } from 'three';

// Curva fechada: rosa de 4 pétalas que passa por cima e por baixo de si mesma (nó).
class Laco extends Curve {
  constructor(forma) { super(); this.forma = forma; }
  getPoint(u, alvo = new Vector3()) {
    const t = u * Math.PI * 2;
    const { d, n, h, esc } = this.forma;
    // círculo grande + círculo pequeno girando ao contrário: n laços que se cruzam entre si;
    // a altura ondula para os cruzamentos passarem por cima e por baixo, como num nó.
    const x = Math.cos(t) + d * Math.cos(-(n - 1) * t);
    const y = Math.sin(t) + d * Math.sin(-(n - 1) * t);
    return alvo.set(x * esc, y * esc, h * Math.sin(n * t));
  }
}

function ambiente(renderer, cores) {
  // Um "estúdio" com painéis de luz coloridos: é o que o cromo reflete.
  const cena = new Scene();
  cena.add(new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: new Color(cores.fundo), side: BackSide })));
  const painel = (cor, x, y, z, w, h, ry = 0, rx = 0) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(cor).multiplyScalar(cores.forca), side: DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); cena.add(m);
  };
  painel(cores.a, -6, 2, 2, 4, 9, Math.PI / 2);
  painel(cores.b, 6, -1, 1, 4, 9, -Math.PI / 2);
  painel(cores.c, 0, 7, 3, 10, 2, 0, Math.PI / 2);
  painel('#ffffff', 2, 3, 8, 3, 3, Math.PI);
  painel(cores.a, -3, -6, -2, 6, 2, 0, -Math.PI / 2);
  const pm = new PMREMGenerator(renderer);
  const env = pm.fromScene(cena, 0.02).texture;
  pm.dispose();
  return env;
}

export function montarOrbe(canvas, opcoes = {}) {
  const cores = { fundo: '#4a5060', a: '#ff6a4d', b: '#6c5cff', c: '#2fd3c4', forca: 2.2, ...opcoes.cores };
  const forma = { d: 0.92, n: 4, h: 0.3, esc: 0.52, ...opcoes.forma };
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  const cena = new Scene();
  cena.environment = ambiente(renderer, cores);
  const camera = new PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 4.6);
  const geo = new TubeGeometry(new Laco(forma), 420, opcoes.grossura ?? 0.075, 28, true);
  const mat = new MeshPhysicalMaterial({ color: '#f4f4f7', metalness: 1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.6, iridescenceIOR: 1.5, iridescenceThicknessRange: [200, 600] });
  const no = new Mesh(geo, mat);
  cena.add(no);

  let estado = 'parado', vel = 0.25, alvoVel = 0.25, escala = 1, alvoEscala = 1, quadro = 0, ultimo = performance.now();
  const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tamanho() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function desenhar(agora = performance.now()) {
    const dt = Math.min(0.05, (agora - ultimo) / 1000); ultimo = agora;
    vel += (alvoVel - vel) * 0.06; escala += (alvoEscala - escala) * 0.1;
    no.rotation.z += vel * dt;
    no.rotation.x = 0.18 + Math.sin(agora / 2400) * 0.12;
    no.rotation.y = Math.sin(agora / 3100) * 0.18;
    const pulso = estado === 'ouvindo' ? 1 + Math.sin(agora / 140) * 0.025 * (opcoes.nivel?.() ?? 1) : 1;
    no.scale.setScalar(escala * pulso);
    renderer.render(cena, camera);
    if (!parado) quadro = requestAnimationFrame(desenhar);
  }
  const ro = new ResizeObserver(() => { tamanho(); if (parado) desenhar(); });
  ro.observe(canvas);
  tamanho();
  desenhar();
  return {
    definirEstado(novo) {
      estado = novo;
      alvoVel = { parado: 0.25, ouvindo: 0.9, pensando: 2.4 }[novo] ?? 0.25;
      alvoEscala = novo === 'parado' ? 1 : 1.06;
      if (parado) desenhar();
    },
    destruir() { cancelAnimationFrame(quadro); ro.disconnect(); geo.dispose(); mat.dispose(); renderer.dispose(); },
  };
}
