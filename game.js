(() => {
  "use strict";

  const COR = {
    vinhoFundo: "#1d0509",
    vinho: "#2b0a12",
    vinhoClaro: "#4a1420",
    rosa: "#e3243b",
    rosaEscura: "#b5172c",
    petala: "#ff8fa3",
    papel: "#f7ede8",
    caule: "#4f9a5a",
    cauleEscuro: "#3c7c46",
  };

  let W = 960;
  let K = 1; // escala horizontal: telas estreitas usam um mundo menor e mais lento
  const GRAVIDADE = 2900;
  const GRAVIDADE_SEGURANDO = 1500;
  const TEMPO_SEGURAR = 0.15;
  const PULO = 930;
  const VEL_INICIAL = 380;
  const VEL_MAX = 980;
  const ACELERACAO = 9;
  const VIDAS = 3;
  const RECUPERA_A_CADA = 12;
  let PLAYER_X = 300;

  const canvas = document.getElementById("jogo");
  const ctx = canvas.getContext("2d");
  const palco = document.getElementById("palco");

  const el = (id) => document.getElementById(id);
  const ui = {
    hud: el("hud"),
    rosas: el("hudRosas"),
    metros: el("hudMetros"),
    vidas: el("hudVidas"),
    inicio: el("telaInicio"),
    fim: el("telaFim"),
    pausa: el("telaPausa"),
    fimTitulo: el("fimTitulo"),
    fimRosas: el("fimRosas"),
    fimMetros: el("fimMetros"),
    fimPontos: el("fimPontos"),
    fimRecorde: el("fimRecorde"),
    recordeInicio: el("recordeInicio"),
    btnSom: el("btnSom"),
  };

  const rickImg = new Image();
  rickImg.src = "assets/rick.png";
  const maoImg = new Image();
  maoImg.src = "assets/mao.png";

  const AVISO_CUTUCADA = 1.35;
  const VEL_MAO = 1100;
  const JANELA_PULO = 0.35; // o "PULA!" aparece nesse finalzinho do aviso, que é quando o pulo dá certo
  const MAO_ALT = 76;

  let H = 440;
  let CHAO = H - 70;
  let dpr = 1;

  function redimensionar() {
    const r = palco.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = Math.round(Math.min(960, Math.max(520, r.width * 1.4)));
    K = W / 960;
    H = Math.round((W * r.height) / r.width);
    CHAO = H - 70;
    PLAYER_X = Math.round(W * 0.31);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const escala = (r.width / W) * dpr;
    canvas.width = Math.round(W * escala);
    canvas.height = Math.round(H * escala);
    ctx.setTransform(escala, 0, 0, escala, 0, 0);
    if (jogador) {
      jogador.x = PLAYER_X;
      if (jogador.noChao) jogador.y = CHAO;
      rickAlvoX = posRick(vidas);
    }
  }

  // ---------- som ----------
  let audio = null;
  let somLigado = localStorage.getItem("rickrun-som") !== "0";
  function atualizarBotaoSom() {
    ui.btnSom.textContent = somLigado ? "🔊 Som" : "🔇 Som";
  }
  function bip(freq, dur, tipo = "square", vol = 0.06, slide = 0) {
    if (!somLigado) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator();
      const g = audio.createGain();
      const t = audio.currentTime;
      o.type = tipo;
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + dur);
    } catch (_) { /* sem áudio */ }
  }
  const som = {
    pulo: () => bip(420, 0.14, "square", 0.04, 380),
    rosa: () => { bip(880, 0.08, "triangle", 0.07); setTimeout(() => bip(1320, 0.1, "triangle", 0.06), 60); },
    bate: () => bip(180, 0.3, "sawtooth", 0.08, -120),
    fim: () => { bip(300, 0.2, "sawtooth", 0.07, -100); setTimeout(() => bip(200, 0.4, "sawtooth", 0.07, -120), 180); },
    vida: () => { bip(660, 0.1, "triangle", 0.06); setTimeout(() => bip(990, 0.15, "triangle", 0.06), 90); },
    alerta: () => { for (let i = 0; i < 3; i++) setTimeout(() => bip(i % 2 ? 620 : 880, 0.12, "square", 0.05), i * 200); },
    cutucada: () => bip(160, 0.28, "sawtooth", 0.06, 700),
    desviou: () => { bip(990, 0.08, "triangle", 0.07); setTimeout(() => bip(1320, 0.08, "triangle", 0.07), 70); setTimeout(() => bip(1760, 0.12, "triangle", 0.06), 140); },
  };

  // ---------- estado ----------
  let estado = "inicio"; // inicio | jogando | pausado | fim
  let jogador, obstaculos, rosas, particulas, falas;
  let vel, distancia, tempo, rosasPegas, vidas, invencivel, semBater;
  let proximoSpawn, rickX, rickAlvoX, rickPegou, tremor, tempoFim;
  let cutucada, proximaCutucada, popups;
  let recorde = Number(localStorage.getItem("rickrun-recorde") || 0);
  let segurando = false;
  let bgOffset = 0;
  let falaTimer = 3;

  const petalasFundo = Array.from({ length: 22 }, () => ({
    x: Math.random() * W,
    y: Math.random() * 500,
    r: 3 + Math.random() * 5,
    v: 15 + Math.random() * 30,
    giro: Math.random() * Math.PI * 2,
  }));

  function resetar() {
    jogador = { x: PLAYER_X, y: CHAO, vy: 0, noChao: true, passo: 0, coyote: 0, buffer: 0, segurar: 0, esmagar: 0 };
    obstaculos = [];
    rosas = [];
    particulas = [];
    falas = [];
    vel = VEL_INICIAL;
    distancia = 0;
    tempo = 0;
    rosasPegas = 0;
    vidas = VIDAS;
    invencivel = 0;
    semBater = 0;
    proximoSpawn = 700;
    rickPegou = false;
    tremor = 0;
    tempoFim = 0;
    rickAlvoX = posRick(vidas);
    rickX = rickAlvoX - 200;
    falaTimer = 2.5;
    cutucada = null;
    proximaCutucada = 15;
    popups = [];
    renderVidas();
  }

  function tamRick() {
    const h = Math.min(H * 0.62, 280, W * 0.3);
    return { h, w: h * (rickImg.naturalWidth / rickImg.naturalHeight || 1.21) };
  }

  function posRick(v) {
    const { w } = tamRick();
    const perdidas = VIDAS - v;
    const longe = -w * 0.32;
    const perto = PLAYER_X - w * 0.88;
    return longe + (perto - longe) * (perdidas / VIDAS);
  }

  function renderVidas() {
    ui.vidas.innerHTML = "";
    for (let i = 0; i < VIDAS; i++) {
      const s = document.createElement("span");
      s.textContent = "🌹";
      if (i >= vidas) s.className = "perdida";
      ui.vidas.appendChild(s);
    }
  }

  function nivel() {
    return Math.floor(tempo / 12);
  }

  // ---------- spawn ----------
  const rand = (a, b) => a + Math.random() * (b - a);
  const escolher = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function espinho(x, alto) {
    const h = alto ? rand(66, 80) : rand(40, 52);
    return { tipo: "espinho", x, w: alto ? 30 : 26, h, y: CHAO - h, seed: Math.random() };
  }

  function presente(x, alturaBase) {
    return { tipo: "presente", x, w: 44, h: 40, y: CHAO - alturaBase - 40, fase: Math.random() * 6 };
  }

  function linhaDeRosas(x, n, y) {
    for (let i = 0; i < n; i++) rosas.push({ x: x + i * 44, y, r: 14, fase: i * 0.6 });
  }

  function arcoDeRosas(cx, largura, altura) {
    const n = 5;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const k = t * 2 - 1;
      rosas.push({ x: cx - largura / 2 + largura * t, y: CHAO - 40 - altura * (1 - k * k), r: 14, fase: i * 0.6 });
    }
  }

  function spawnar() {
    const lv = nivel();
    const v = vel * K;
    const x = W + 60;
    const padroes = [{ p: "baixo", peso: 4 }, { p: "alto", peso: 2 + lv * 0.4 }];
    if (lv >= 1) padroes.push({ p: "duplo", peso: 1.5 + lv * 0.4 });
    if (lv >= 2) padroes.push({ p: "presenteAlto", peso: 1.2 + lv * 0.3 });
    if (lv >= 3) padroes.push({ p: "triplo", peso: 0.8 + lv * 0.3 });
    if (lv >= 4) padroes.push({ p: "combo", peso: 0.8 + lv * 0.25 });
    if (lv >= 2) padroes.push({ p: "presenteBaixo", peso: 0.8 + lv * 0.2 });

    const total = padroes.reduce((s, p) => s + p.peso, 0);
    let r = Math.random() * total;
    let escolhido = padroes[0].p;
    for (const p of padroes) { r -= p.peso; if (r <= 0) { escolhido = p.p; break; } }

    let largura = 30;
    switch (escolhido) {
      case "baixo":
        obstaculos.push(espinho(x, false));
        if (Math.random() < 0.5) arcoDeRosas(x + 13, 200, 120);
        break;
      case "alto":
        obstaculos.push(espinho(x, true));
        if (Math.random() < 0.45) arcoDeRosas(x + 15, 220, 150);
        break;
      case "duplo":
        obstaculos.push(espinho(x, false), espinho(x + 30, Math.random() < 0.4));
        largura = 60;
        if (Math.random() < 0.4) arcoDeRosas(x + 30, 240, 150);
        break;
      case "triplo":
        obstaculos.push(espinho(x, false), espinho(x + 28, true), espinho(x + 56, false));
        largura = 86;
        break;
      case "presenteAlto":
        // passa por baixo correndo; se pular, bate
        obstaculos.push(presente(x, 92));
        largura = 44;
        if (Math.random() < 0.7) linhaDeRosas(x - 20, 3, CHAO - 30);
        break;
      case "presenteBaixo":
        // tem que pular
        obstaculos.push(presente(x, 10));
        largura = 44;
        if (Math.random() < 0.5) arcoDeRosas(x + 22, 220, 140);
        break;
      case "combo":
        obstaculos.push(espinho(x, false));
        obstaculos.push(presente(x + 140 + v * 0.78, 92));
        largura = 190 + v * 0.78;
        break;
    }

    if (Math.random() < 0.35) {
      linhaDeRosas(x + largura + rand(140, 220), Math.floor(rand(3, 6)), Math.random() < 0.5 ? CHAO - 30 : CHAO - 120);
    }

    const aperto = Math.min(0.35, lv * 0.045);
    const tempoAr = (2 * PULO) / GRAVIDADE;
    const minimo = v * tempoAr * 1.05 + largura;
    proximoSpawn = minimo + v * rand(0.25, 1.2) * (1 - aperto) + rand(40, 160) * (1 - aperto) * K;
  }

  // ---------- input ----------
  function pular() {
    if (estado !== "jogando") return;
    jogador.buffer = 0.12;
  }

  let ultimoAperto = 0;
  function apertar() {
    const agora = performance.now();
    if (agora - ultimoAperto < 120) return;
    ultimoAperto = agora;
    segurando = true;
    if (estado === "inicio") return iniciar();
    if (estado === "fim") {
      if (tempoFim > 0.6) iniciar();
      return;
    }
    if (estado === "pausado") return despausar();
    pular();
  }
  function soltar() { segurando = false; }

  window.addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "KeyW"].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) apertar();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (estado === "jogando") pausar();
      else if (estado === "pausado") despausar();
    } else if (e.code === "KeyM") {
      alternarSom();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (["Space", "ArrowUp", "KeyW"].includes(e.code)) soltar();
  });

  canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); apertar(); });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("pointerup", soltar);
  window.addEventListener("pointercancel", soltar);

  el("btnJogar").addEventListener("click", (e) => { e.stopPropagation(); iniciar(); });
  el("btnDeNovo").addEventListener("click", (e) => { e.stopPropagation(); iniciar(); });
  el("btnVoltar").addEventListener("click", (e) => { e.stopPropagation(); despausar(); });
  el("btnPausa").addEventListener("click", (e) => {
    e.stopPropagation();
    if (estado === "jogando") pausar(); else if (estado === "pausado") despausar();
  });
  ui.btnSom.addEventListener("click", alternarSom);

  function alternarSom() {
    somLigado = !somLigado;
    localStorage.setItem("rickrun-som", somLigado ? "1" : "0");
    atualizarBotaoSom();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && estado === "jogando") pausar();
  });

  function iniciar() {
    resetar();
    estado = "jogando";
    ui.inicio.hidden = true;
    ui.fim.hidden = true;
    ui.pausa.hidden = true;
    ui.hud.hidden = false;
    falar("Uma rosa, tropa?");
  }
  function pausar() { estado = "pausado"; ui.pausa.hidden = false; }
  function despausar() { estado = "jogando"; ui.pausa.hidden = true; ultimo = performance.now(); }

  function pontos() {
    return Math.floor(distancia / 10) + rosasPegas * 10;
  }

  function terminar() {
    estado = "fim";
    rickPegou = true;
    cutucada = null;
    tempoFim = 0;
    som.fim();
    const p = pontos();
    const novo = p > recorde;
    if (novo) {
      recorde = p;
      localStorage.setItem("rickrun-recorde", String(recorde));
    }
    ui.fimTitulo.textContent = escolher(["Uma rosa, tropa?", "Cadê a rosa?", "O Rick te pegou!", "Manda a rosa aí!"]);
    ui.fimRosas.textContent = rosasPegas;
    ui.fimMetros.textContent = Math.floor(distancia / 10);
    ui.fimPontos.textContent = p;
    ui.fimRecorde.textContent = novo ? "Novo recorde! 🌹" : `Recorde: ${recorde}`;
    ui.recordeInicio.textContent = recorde;
    setTimeout(() => {
      if (estado === "fim") { ui.fim.hidden = false; ui.hud.hidden = true; }
    }, 700);
  }

  function falar(texto) {
    falas.push({ texto, vida: 2.2 });
  }

  // ---------- update ----------
  function colide(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function caixaJogador() {
    return { x: jogador.x - 14, y: jogador.y - 66, w: 28, h: 62 };
  }

  function explodir(x, y, cor, n = 10, forca = 220) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = forca * (0.4 + Math.random() * 0.6);
      particulas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, vida: 0.6 + Math.random() * 0.3, cor, r: 2 + Math.random() * 3 });
    }
  }

  function atualizar(dt) {
    bgOffset += vel * K * dt;

    for (const p of petalasFundo) {
      p.x -= (p.v + vel * K * 0.15) * dt;
      p.y += p.v * 0.4 * dt;
      p.giro += dt * 2;
      if (p.x < -20) { p.x = W + 20; p.y = Math.random() * H * 0.6; }
      if (p.y > CHAO) p.y = -10;
    }

    for (const p of particulas) {
      p.vida -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 900 * dt;
    }
    particulas = particulas.filter((p) => p.vida > 0);

    for (const f of falas) f.vida -= dt;
    falas = falas.filter((f) => f.vida > 0);

    for (const p of popups) { p.vida -= dt; p.y -= 40 * dt; }
    popups = popups.filter((p) => p.vida > 0);

    if (tremor > 0) tremor = Math.max(0, tremor - dt * 30);

    if (estado === "fim") {
      tempoFim += dt;
      rickX += (jogador.x - tamRick().w * 0.45 - rickX) * Math.min(1, dt * 6);
      vel = Math.max(0, vel - 1200 * dt);
      return;
    }
    if (estado !== "jogando") {
      rickX += (rickAlvoX - rickX) * Math.min(1, dt * 2);
      return;
    }

    tempo += dt;
    vel = Math.min(VEL_MAX, vel + ACELERACAO * dt * (1 + nivel() * 0.08));
    distancia += vel * dt;

    // jogador
    const j = jogador;
    j.buffer -= dt;
    j.coyote -= dt;
    if (j.buffer > 0 && (j.noChao || j.coyote > 0)) {
      j.vy = -PULO;
      j.noChao = false;
      j.coyote = 0;
      j.buffer = 0;
      j.segurar = TEMPO_SEGURAR;
      j.esmagar = -0.2;
      som.pulo();
      explodir(j.x, CHAO, COR.petala, 5, 90);
    }
    if (!segurando) j.segurar = 0;
    const g = j.segurar > 0 && j.vy < 0 ? GRAVIDADE_SEGURANDO : GRAVIDADE;
    j.segurar -= dt;
    j.vy += g * dt;
    j.y += j.vy * dt;
    if (j.y >= CHAO) {
      if (!j.noChao) { j.esmagar = 0.25; }
      j.y = CHAO;
      j.vy = 0;
      j.noChao = true;
      j.coyote = 0.08;
    } else if (j.noChao) {
      j.noChao = false;
    }
    const v = vel * K;
    j.passo += dt * (v / 38);
    j.esmagar += (0 - j.esmagar) * Math.min(1, dt * 12);

    // spawn
    if (!cutucada) {
      proximoSpawn -= v * dt;
      if (proximoSpawn <= 0) spawnar();
    }

    const dx = v * dt;
    for (const o of obstaculos) { o.x -= dx; if (o.fase !== undefined) o.fase += dt * 3; }
    for (const r of rosas) { r.x -= dx; r.fase += dt * 4; }
    obstaculos = obstaculos.filter((o) => o.x + o.w > -60);

    const cj = caixaJogador();

    // rosas
    rosas = rosas.filter((r) => {
      if (r.x < -40) return false;
      const dxr = r.x - jogador.x;
      const dyr = r.y - (jogador.y - 36);
      if (dxr * dxr + dyr * dyr < (r.r + 26) * (r.r + 26)) {
        rosasPegas++;
        som.rosa();
        explodir(r.x, r.y, COR.petala, 8, 160);
        if (rosasPegas % 25 === 0) falar(escolher(["Agora manda uma!", "Rosa demais!", "Tá rico, hein?"]));
        return false;
      }
      return true;
    });

    // obstáculos
    if (invencivel > 0) invencivel -= dt;
    else {
      for (const o of obstaculos) {
        const caixa = o.tipo === "espinho"
          ? { x: o.x + 4, y: o.y + 6, w: o.w - 8, h: o.h - 6 }
          : { x: o.x + 4, y: o.y + 4, w: o.w - 8, h: o.h - 8 };
        if (colide(cj, caixa)) {
          bater();
          break;
        }
      }
    }

    atualizarCutucada(dt, cj);
    if (estado !== "jogando") return;

    // Rick
    semBater += dt;
    if (semBater > RECUPERA_A_CADA && vidas < VIDAS) {
      vidas++;
      semBater = 0;
      som.vida();
      renderVidas();
      falar(escolher(["Volta aqui!", "Corre não!", "Espera aí, tropa!"]));
    }
    rickAlvoX = posRick(vidas);
    rickX += (rickAlvoX - rickX) * Math.min(1, dt * 3);

    falaTimer -= dt;
    if (falaTimer <= 0) {
      falaTimer = rand(5, 9);
      falar(escolher(["Uma rosa, tropa?", "Cadê a rosa?", "Manda uma rosa!", "Live às 21h!", "Segura a batalha!", "Só uma rosinha!"]));
    }

    ui.rosas.textContent = rosasPegas;
    ui.metros.textContent = Math.floor(distancia / 10);
  }

  // ---------- cutucada do Rick ----------
  function caixaMao(c) {
    const topo = c.baixa ? CHAO - 70 : CHAO - 160;
    const largura = MAO_ALT * (maoImg.naturalWidth / maoImg.naturalHeight || 1.46);
    return {
      desenho: { x: c.x, y: topo, w: largura, h: MAO_ALT },
      hit: c.baixa
        ? { x: c.x + 10, y: CHAO - 58, w: largura - 16, h: 50 }
        : { x: c.x + 10, y: CHAO - 150, w: largura - 16, h: 56 },
    };
  }

  function comecarCutucada() {
    const lv = nivel();
    const baixa = Math.random() < 0.5;
    const fila = lv >= 4 && Math.random() < 0.5 ? [!baixa] : [];
    cutucada = { fase: "aviso", t: AVISO_CUTUCADA, baixa, fila, x: 0, desviou: false, acertou: false };

    // o Rick abre caminho: some com os obstáculos que chegariam junto com a mão
    obstaculos = obstaculos.filter((o) => {
      if (o.x > jogador.x + 40) {
        explodir(o.x + o.w / 2, o.y + o.h / 2, COR.caule, 6, 140);
        return false;
      }
      return true;
    });
    som.alerta();
    falar(escolher(["Vem cá, tropa!", "Deixa eu te cutucar!", "Cadê minha rosa?"]));
  }

  function atualizarCutucada(dt, cj) {
    if (!cutucada) {
      if (tempo > 8) proximaCutucada -= dt;
      if (proximaCutucada <= 0) comecarCutucada();
      return;
    }
    const c = cutucada;
    const { w: rw } = tamRick();

    if (c.fase === "aviso") {
      const antes = c.t;
      c.t -= dt;
      if (c.baixa && antes > JANELA_PULO && c.t <= JANELA_PULO) bip(1200, 0.15, "square", 0.06);
      c.x = rickX + rw * 0.55;
      if (c.t <= 0) {
        c.fase = "voando";
        som.cutucada();
        tremor = Math.max(tremor, 4);
      }
      return;
    }

    c.x += VEL_MAO * K * dt;
    const { hit } = caixaMao(c);

    if (!c.acertou && !c.desviou) {
      if (invencivel <= 0 && colide(cj, hit)) {
        c.acertou = true;
        explodir(jogador.x, jogador.y - 40, COR.petala, 10, 220);
        bater();
        if (estado !== "jogando") return;
        falar(escolher(["Cutuquei!", "Peguei, hein!", "Agora manda a rosa!"]));
      } else if (hit.x > cj.x + cj.w) {
        c.desviou = true;
        if (invencivel <= 0) {
          rosasPegas += 3;
          som.desviou();
          popups.push({ texto: "Desviou! +3 🌹", x: jogador.x, y: jogador.y - 90, vida: 1.2 });
        }
      }
    }

    if (c.x > W + 40) {
      if (c.fila.length) {
        cutucada = { fase: "aviso", t: AVISO_CUTUCADA * 0.7, baixa: c.fila.shift(), fila: c.fila, x: 0, desviou: false, acertou: false };
        som.alerta();
      } else {
        cutucada = null;
        proximaCutucada = rand(14, 22) * (1 - Math.min(0.3, nivel() * 0.04));
        proximoSpawn = Math.max(proximoSpawn, vel * K * 0.6);
      }
    }
  }

  function bater() {
    vidas--;
    semBater = 0;
    tremor = 10;
    som.bate();
    explodir(jogador.x, jogador.y - 40, COR.rosa, 16, 260);
    renderVidas();
    if (vidas <= 0) {
      terminar();
    } else {
      invencivel = 1.3;
      falar(escolher(["Te peguei quase!", "Tá chegando, hein?", "Uma rosa, tropa?"]));
    }
  }

  // ---------- desenho ----------
  function desenharFundo() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#3a0d18");
    g.addColorStop(0.6, COR.vinho);
    g.addColorStop(1, COR.vinhoFundo);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // brilho rosa no canto
    const rg = ctx.createRadialGradient(W * 0.85, -40, 10, W * 0.85, -40, 420);
    rg.addColorStop(0, "rgba(227,36,59,0.35)");
    rg.addColorStop(1, "rgba(227,36,59,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    // listras diagonais vermelhas (tipo o adesivo)
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.strokeStyle = COR.rosa;
    ctx.lineWidth = 18;
    const off = (bgOffset * 0.1) % 120;
    for (let x = -H - off; x < W + H; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + H * 0.6, H);
      ctx.stroke();
    }
    ctx.restore();

    // texto gigante ao fundo
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = COR.papel;
    ctx.font = "900 120px 'Big Shoulders Display', Impact, sans-serif";
    ctx.textBaseline = "middle";
    const frase = "UMA ROSA, TROPA?  ";
    const larg = ctx.measureText(frase).width;
    const ox = -((bgOffset * 0.2) % larg);
    for (let x = ox; x < W; x += larg) ctx.fillText(frase, x, H * 0.32);
    ctx.restore();

    // arbustos de rosa ao longe
    desenharArbustos(0.25, CHAO - 10, 0.5, "#3d0f1a", "#5c1626");
    desenharArbustos(0.5, CHAO + 4, 0.8, "#2a0a12", "#7a1a2c");

    // pétalas caindo
    for (const p of petalasFundo) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.giro);
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = COR.petala;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // chão
    const gc = ctx.createLinearGradient(0, CHAO, 0, H);
    gc.addColorStop(0, "#3a0d18");
    gc.addColorStop(1, "#14030a");
    ctx.fillStyle = gc;
    ctx.fillRect(0, CHAO, W, H - CHAO);
    ctx.fillStyle = COR.rosa;
    ctx.fillRect(0, CHAO, W, 4);
    ctx.fillStyle = "rgba(255,143,163,0.18)";
    const passo = 60;
    const o2 = -(bgOffset % passo);
    for (let x = o2; x < W; x += passo) ctx.fillRect(x, CHAO + 18, 26, 3);
    for (let x = o2 * 1.4; x < W; x += passo * 1.6) ctx.fillRect(x + 20, CHAO + 40, 14, 2);
  }

  function desenharArbustos(parallax, base, escala, corArbusto, corFlor) {
    const passo = 180 * escala;
    const off = (bgOffset * parallax) % passo;
    for (let i = -1; i < W / passo + 2; i++) {
      const x = i * passo - off;
      const s = Math.sin((i + Math.floor((bgOffset * parallax) / passo)) * 12.9898) * 0.5 + 0.5;
      const h = (40 + s * 50) * escala;
      ctx.fillStyle = corArbusto;
      ctx.beginPath();
      ctx.ellipse(x, base, 70 * escala, h, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = corFlor;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(x - 30 * escala + k * 30 * escala, base - h * (0.5 + 0.3 * ((k + s * 3) % 1)), 7 * escala, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function desenharRick() {
    if (!rickImg.complete || !rickImg.naturalWidth) return;
    const { w, h } = tamRick();
    const bob = Math.sin(performance.now() / 160) * 6;
    const incl = Math.sin(performance.now() / 260) * 0.04;
    const y = CHAO - h + 18 + bob;
    ctx.save();
    const chacoalho = cutucada && cutucada.fase === "aviso" ? 5 : 0;
    ctx.translate(rickX + w / 2 + (Math.random() - 0.5) * chacoalho, y + h / 2 + (Math.random() - 0.5) * chacoalho);
    ctx.rotate(incl + (rickPegou ? 0.1 : 0));
    const sombra = ctx.createRadialGradient(0, h / 2 - 10, 10, 0, h / 2 - 10, w * 0.6);
    sombra.addColorStop(0, "rgba(0,0,0,0.45)");
    sombra.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sombra;
    ctx.fillRect(-w * 0.6, h / 2 - 40, w * 1.2, 60);
    ctx.drawImage(rickImg, -w / 2, -h / 2, w, h);
    ctx.restore();

    // balão de fala
    const f = falas[falas.length - 1];
    if (f) {
      const alpha = Math.min(1, f.vida * 3);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "800 17px Onest, system-ui, sans-serif";
      const tw = ctx.measureText(f.texto).width;
      const bx = Math.max(10, rickX + w * 0.55);
      const by = Math.max(56, y - 6);
      const pw = tw + 26;
      ctx.fillStyle = COR.papel;
      redondo(bx, by - 34, pw, 36, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx + 18, by + 1);
      ctx.lineTo(bx + 8, by + 14);
      ctx.lineTo(bx + 32, by + 1);
      ctx.fill();
      ctx.fillStyle = COR.rosaEscura;
      ctx.textBaseline = "middle";
      ctx.fillText(f.texto, bx + 13, by - 15);
      ctx.restore();
    }
  }

  function redondo(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function desenharFlor(cx, cy, r, corA, corB) {
    ctx.fillStyle = corB;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = corA;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = corB;
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.35, 0.3, Math.PI * 1.7);
    ctx.stroke();
  }

  function desenharJogador() {
    const j = jogador;
    if (invencivel > 0 && Math.floor(invencivel * 14) % 2 === 0 && estado === "jogando") return;
    const noAr = !j.noChao;
    const sx = 1 + j.esmagar * 0.35;
    const sy = 1 - j.esmagar * 0.35;

    // sombra no chão
    const alt = CHAO - j.y;
    ctx.fillStyle = `rgba(0,0,0,${0.35 * Math.max(0.2, 1 - alt / 200)})`;
    ctx.beginPath();
    ctx.ellipse(j.x, CHAO + 3, 22 * Math.max(0.4, 1 - alt / 250), 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(j.x, j.y);
    ctx.scale(sx, sy);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const fase = j.passo;
    const perna = noAr ? 0.6 : Math.sin(fase);
    const perna2 = noAr ? -0.9 : Math.sin(fase + Math.PI);
    const bob = noAr ? 0 : Math.abs(Math.sin(fase)) * -3;

    // pernas (caule)
    ctx.strokeStyle = COR.cauleEscuro;
    ctx.lineWidth = 6;
    desenharPerna(-2, -24 + bob, perna2);
    ctx.strokeStyle = COR.caule;
    desenharPerna(2, -24 + bob, perna);

    // corpo
    ctx.strokeStyle = COR.caule;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, -24 + bob);
    ctx.quadraticCurveTo(3, -38 + bob, 0, -50 + bob);
    ctx.stroke();

    // folhas (braços)
    const braco = noAr ? -1.2 : Math.sin(fase + Math.PI) * 0.9;
    ctx.fillStyle = COR.caule;
    folha(0, -40 + bob, -0.6 + braco * 0.5, 1);
    ctx.fillStyle = COR.cauleEscuro;
    folha(0, -40 + bob, Math.PI + 0.6 - braco * 0.5, 1);

    // cabeça de rosa
    const hy = -64 + bob;
    ctx.fillStyle = COR.cauleEscuro;
    ctx.beginPath();
    ctx.moveTo(-10, hy + 10);
    ctx.lineTo(0, hy + 18);
    ctx.lineTo(10, hy + 10);
    ctx.fill();
    desenharFlor(0, hy, 17, COR.rosa, COR.rosaEscura);
    ctx.fillStyle = "#ff5a70";
    ctx.beginPath();
    ctx.arc(-5, hy - 6, 4, 0, Math.PI * 2);
    ctx.fill();

    // olhinhos
    const assustado = vidas <= 1 || estado === "fim";
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(3, hy - 1, assustado ? 4.2 : 3.4, 0, Math.PI * 2);
    ctx.arc(11, hy - 1, assustado ? 4.2 : 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COR.vinhoFundo;
    ctx.beginPath();
    ctx.arc(1.8, hy - 1, 1.8, 0, Math.PI * 2);
    ctx.arc(9.8, hy - 1, 1.8, 0, Math.PI * 2);
    ctx.fill();
    if (assustado) {
      ctx.fillStyle = "#8fd0ff";
      ctx.beginPath();
      ctx.ellipse(16, hy - 8, 2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function desenharPerna(x, y, ang) {
    const coxa = 13;
    const canela = 12;
    const kx = x + Math.sin(ang) * coxa;
    const ky = y + Math.cos(ang) * coxa;
    const ang2 = ang - Math.max(0, -ang) * 1.2 - 0.3;
    const px = kx + Math.sin(ang2) * canela;
    const py = ky + Math.cos(ang2) * canela;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(kx, ky);
    ctx.lineTo(px, py);
    ctx.lineTo(px + 6, py);
    ctx.stroke();
  }

  function folha(x, y, ang, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(9 * s, -7 * s, 20 * s, 0);
    ctx.quadraticCurveTo(9 * s, 7 * s, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  function desenharEspinho(o) {
    const cx = o.x + o.w / 2;
    ctx.save();
    ctx.strokeStyle = COR.cauleEscuro;
    ctx.fillStyle = COR.cauleEscuro;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, CHAO);
    ctx.quadraticCurveTo(cx + (o.seed - 0.5) * 14, o.y + o.h / 2, cx, o.y + 8);
    ctx.stroke();
    ctx.strokeStyle = COR.caule;
    ctx.lineWidth = 4;
    ctx.stroke();

    // espinhos
    ctx.fillStyle = "#c8d9a0";
    const n = Math.max(3, Math.floor(o.h / 14));
    for (let i = 0; i < n; i++) {
      const yy = CHAO - 10 - i * ((o.h - 14) / n);
      const lado = i % 2 === 0 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(cx + lado * 3, yy);
      ctx.lineTo(cx + lado * 13, yy - 5);
      ctx.lineTo(cx + lado * 3, yy - 7);
      ctx.fill();
    }
    // folhinhas
    ctx.fillStyle = COR.caule;
    folha(cx, o.y + o.h * 0.55, -0.5, 0.8);
    folha(cx, o.y + o.h * 0.35, Math.PI + 0.5, 0.7);
    // botão murcho no topo
    desenharFlor(cx, o.y + 6, 8, COR.vinhoClaro, "#2a0a12");
    ctx.restore();
  }

  function desenharPresente(o) {
    const fl = Math.sin(o.fase) * 4;
    const x = o.x, y = o.y + fl, w = o.w, h = o.h;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(x + w / 2, CHAO + 3, w * 0.4, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#25f4ee";
    redondo(x - 2, y + 2, w, h, 6);
    ctx.fill();
    ctx.fillStyle = "#fe2c55";
    redondo(x + 2, y - 2, w, h, 6);
    ctx.fill();
    ctx.fillStyle = "#111";
    redondo(x, y, w, h, 6);
    ctx.fill();
    ctx.fillStyle = COR.rosa;
    ctx.fillRect(x + w / 2 - 4, y, 8, h);
    ctx.fillRect(x, y + 12, w, 7);
    ctx.strokeStyle = COR.petala;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x + w / 2 - 8, y - 4, 8, 5, -0.4, 0, Math.PI * 2);
    ctx.ellipse(x + w / 2 + 8, y - 4, 8, 5, 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function desenharRosa(r) {
    const esc = Math.abs(Math.cos(r.fase * 0.5));
    const w = r.r * Math.max(0.25, esc);
    const y = r.y + Math.sin(r.fase) * 3;
    ctx.save();
    ctx.translate(r.x, y);
    ctx.fillStyle = "rgba(255,90,138,0.22)";
    ctx.beginPath();
    ctx.arc(0, 0, r.r * 1.6, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(-w * 0.3, -r.r * 0.3, 1, 0, 0, r.r);
    g.addColorStop(0, "#ffe0e7");
    g.addColorStop(0.45, COR.petala);
    g.addColorStop(1, "#e8577a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, w, r.r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ff5a8a";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (esc > 0.5) {
      ctx.scale(esc, 1);
      desenharFlor(0, -1, 6.5, "#ff3d6e", "#d92a5a");
    }
    ctx.restore();
  }

  function desenharParticulas() {
    for (const p of particulas) {
      ctx.globalAlpha = Math.max(0, p.vida * 1.5);
      ctx.fillStyle = p.cor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function desenharVelocidade() {
    if (estado !== "jogando" || vel < 600) return;
    const a = Math.min(0.35, (vel - 600) / 1000);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = COR.petala;
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const y = ((i * 97 + bgOffset * 0.05) % (CHAO - 20)) + 10;
      const x = W - ((bgOffset * 1.5 + i * 211) % (W + 200));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 60 + (i % 3) * 30, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function desenharCutucada() {
    const c = cutucada;
    if (!c || !maoImg.complete || !maoImg.naturalWidth) return;
    const { desenho: d, hit } = caixaMao(c);
    const piscar = Math.floor(performance.now() / 120) % 2 === 0;

    // faixa de perigo na altura da mão
    ctx.save();
    ctx.globalAlpha = c.fase === "aviso" ? (piscar ? 0.32 : 0.16) : 0.12;
    ctx.fillStyle = COR.rosa;
    ctx.fillRect(0, hit.y, W, hit.h);
    ctx.globalAlpha = c.fase === "aviso" ? 0.9 : 0.4;
    ctx.strokeStyle = COR.petala;
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -performance.now() / 20;
    ctx.strokeRect(-10, hit.y, W + 20, hit.h);
    ctx.restore();

    ctx.save();
    if (c.fase === "aviso") {
      // a mão aparece atrás do Rick, puxando pra trás antes de cutucar
      const progresso = 1 - c.t / AVISO_CUTUCADA;
      const recuo = Math.sin(progresso * Math.PI) * 18;
      ctx.globalAlpha = Math.min(1, progresso * 3);
      ctx.translate((Math.random() - 0.5) * 4 - recuo, (Math.random() - 0.5) * 4);
      ctx.drawImage(maoImg, d.x - d.w * 0.4, d.y, d.w, d.h);
    } else {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = COR.papel;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      for (let i = 0; i < 4; i++) {
        const yy = d.y + d.h * (0.2 + i * 0.2);
        ctx.beginPath();
        ctx.moveTo(d.x - 20 - i * 15, yy);
        ctx.lineTo(d.x - 90 - i * 25, yy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(maoImg, d.x, d.y, d.w, d.h);
    }
    ctx.restore();
  }

  function desenharAvisoCutucada() {
    const c = cutucada;
    if (!c || c.fase !== "aviso") return;
    const progresso = 1 - c.t / AVISO_CUTUCADA;
    const cx = W / 2 + 60;
    const cy = Math.max(110, H * 0.24);
    const escala = 1 + Math.sin(performance.now() / 80) * 0.04;
    const titulo = c.baixa ? "CUTUCADA POR BAIXO ↓" : "CUTUCADA POR CIMA ↑";
    const acao = !c.baixa ? "NÃO PULA!" : c.t > JANELA_PULO ? "PREPARA..." : "PULA!";

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(escala, escala);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = "900 46px 'Big Shoulders Display', Impact, sans-serif";
    const largura = Math.max(ctx.measureText(acao).width, 240) + 60;
    ctx.fillStyle = "rgba(29,5,9,0.85)";
    redondo(-largura / 2, -52, largura, 104, 20);
    ctx.fill();
    ctx.strokeStyle = COR.rosa;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = COR.petala;
    ctx.font = "800 15px Onest, system-ui, sans-serif";
    ctx.fillText("⚠ " + titulo, 0, -28);

    const agora = c.baixa && c.t <= JANELA_PULO;
    ctx.fillStyle = agora ? COR.rosa : Math.floor(performance.now() / 150) % 2 ? COR.papel : COR.petala;
    ctx.font = `900 ${agora ? 56 : 46}px 'Big Shoulders Display', Impact, sans-serif`;
    ctx.fillText(acao, 0, 10);

    // barra do tempo até a mão sair
    ctx.fillStyle = "rgba(247,237,232,0.15)";
    redondo(-largura / 2 + 20, 38, largura - 40, 6, 3);
    ctx.fill();
    ctx.fillStyle = COR.rosa;
    redondo(-largura / 2 + 20, 38, (largura - 40) * (1 - progresso), 6, 3);
    ctx.fill();
    ctx.restore();
  }

  function desenharPopups() {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "900 26px 'Big Shoulders Display', Impact, sans-serif";
    for (const p of popups) {
      ctx.globalAlpha = Math.min(1, p.vida * 2);
      ctx.lineWidth = 5;
      ctx.strokeStyle = COR.vinhoFundo;
      ctx.strokeText(p.texto, p.x, p.y);
      ctx.fillStyle = COR.petala;
      ctx.fillText(p.texto, p.x, p.y);
    }
    ctx.restore();
  }

  function desenhar() {
    ctx.save();
    if (tremor > 0) ctx.translate((Math.random() - 0.5) * tremor, (Math.random() - 0.5) * tremor);
    desenharFundo();
    desenharVelocidade();
    for (const r of rosas) desenharRosa(r);
    for (const o of obstaculos) (o.tipo === "espinho" ? desenharEspinho : desenharPresente)(o);
    if (estado !== "inicio") desenharJogador();
    desenharRick();
    desenharCutucada();
    desenharParticulas();
    desenharPopups();
    desenharAvisoCutucada();

    if (estado === "jogando" && tempo < 2.5 && !cutucada) {
      ctx.globalAlpha = Math.min(1, 2.5 - tempo);
      ctx.fillStyle = COR.papel;
      ctx.font = "900 44px 'Big Shoulders Display', Impact, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CORRE!", W / 2 + 80, H * 0.35);
      ctx.textAlign = "left";
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // ---------- loop ----------
  let ultimo = performance.now();
  function loop(agora) {
    const dt = Math.min(0.033, (agora - ultimo) / 1000);
    ultimo = agora;
    if (estado !== "pausado") atualizar(dt);
    desenhar();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", redimensionar);
  new ResizeObserver(redimensionar).observe(palco);
  redimensionar();
  resetar();
  rickX = rickAlvoX;
  vel = VEL_INICIAL * 0.6;

  if (window.matchMedia("(pointer: coarse)").matches) {
    document.querySelector("#telaInicio .dica").textContent = "Toca na tela pra pular · segura pra pular mais alto";
    document.querySelector("#telaFim .dica").textContent = "Toca na tela pra jogar de novo";
  }
  ui.fim.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    if (tempoFim > 0.6) iniciar();
  });
  atualizarBotaoSom();
  ui.recordeInicio.textContent = recorde;
  requestAnimationFrame(loop);
})();
