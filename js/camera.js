// Câmera em tela cheia, com captura em sequência e contorno da folha ao vivo.
import { $, toast, plural } from './ui.js';
import { detectCorners, freeCanvas, makeCanvas, toJpeg } from './images.js';

const dlg = $('#dlgCamera'), video = $('#camVideo'), overlay = $('#camQuad'), poly = $('polygon', overlay);
const shot = $('#camShot'), done = $('#camDone'), torch = $('#camTorch'), errBox = $('#camError'), hint = $('#camHint');

let stream = null, track = null, session = 0, count = 0, handlers = null, lastUrl = '';

const ERRORS = {
  NotAllowedError: ['A câmera está bloqueada', 'Libere o acesso à câmera nas permissões deste site, ou use a câmera do próprio aparelho.'],
  NotFoundError: ['Nenhuma câmera encontrada', 'Conecte uma câmera ou importe as fotos da galeria.'],
  NotReadableError: ['A câmera está em uso', 'Feche outros aplicativos que usam a câmera e tente de novo.'],
};

function showError(err) {
  const [title, text] = ERRORS[err?.name] || ['A câmera não abriu', 'Use a câmera do próprio aparelho ou tente de novo.'];
  $('#camErrTitle').textContent = title; $('#camErrText').textContent = text;
  errBox.hidden = false; shot.disabled = true; hint.textContent = '';
}

function stop() {
  session++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = track = null; video.srcObject = null;
  poly.setAttribute('points', ''); torch.hidden = true; shot.disabled = true;
}

async function start() {
  stop();
  const my = session;
  errBox.hidden = true; hint.textContent = 'Abrindo a câmera…';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem suporte');
    const s = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    });
    if (my !== session) return s.getTracks().forEach((t) => t.stop()); // fechou enquanto abria
    stream = s; track = s.getVideoTracks()[0];
    video.srcObject = s;
    await video.play();
    track.addEventListener('ended', () => { if (my === session) showError({ name: 'NotReadableError' }); });
    const caps = track.getCapabilities?.() || {};
    torch.hidden = !caps.torch; torch.setAttribute('aria-pressed', 'false');
    if (caps.focusMode?.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    shot.disabled = false; hint.textContent = 'Enquadre a folha inteira';
    watch(my);
  } catch (err) {
    if (my !== session || err.name === 'AbortError') return;
    console.warn(err); showError(err);
  }
}

/** Contorna a folha em tempo real. Uma análise por vez, com pausa para poupar bateria. */
async function watch(my) {
  let miss = 0;
  while (my === session && dlg.open) {
    if (!document.hidden && video.videoWidth) {
      const w = video.videoWidth, h = video.videoHeight;
      const q = await detectCorners(video, w, h, 260).catch(() => null);
      if (my !== session) return;
      if (q) {
        miss = 0;
        overlay.setAttribute('viewBox', `0 0 ${w} ${h}`);
        poly.setAttribute('points', q.map((p) => `${p.x * w},${p.y * h}`).join(' '));
        hint.textContent = 'Folha encontrada';
      } else if (++miss > 2) { poly.setAttribute('points', ''); hint.textContent = 'Enquadre a folha inteira'; }
    }
    await new Promise((r) => { setTimeout(r, 260); });
  }
}

async function grabFrame() {
  const c = makeCanvas(video.videoWidth, video.videoHeight);
  c.getContext('2d', { alpha: false }).drawImage(video, 0, 0);
  const blob = await toJpeg(c, 0.95);
  freeCanvas(c);
  return blob;
}

/** Foto na resolução do sensor quando o navegador permite (Android); senão, o quadro do vídeo. */
async function takePicture() {
  if ('ImageCapture' in window && track?.readyState === 'live') {
    try {
      const photo = new ImageCapture(track).takePhoto();
      photo.catch(() => {});
      const blob = await Promise.race([photo, new Promise((_, no) => { setTimeout(no, 3500, new Error('demorou')); })]);
      if (blob?.size > 20000) return blob;
    } catch { /* cai para o quadro do vídeo */ }
  }
  return grabFrame();
}

function updateCount() {
  done.disabled = count === 0;
  $('#camDoneText').textContent = count ? `Concluir (${count})` : 'Concluir';
}

shot.addEventListener('click', async () => {
  if (shot.disabled) return;
  shot.disabled = true;
  const my = session, flash = $('#camFlash');
  flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
  navigator.vibrate?.(15);
  try {
    const blob = await takePicture();
    count++; updateCount();
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob);
    const img = new Image(); img.alt = ''; img.src = lastUrl;
    $('#camLast').replaceChildren(img);
    handlers.onShot(blob);
    hint.textContent = `${plural(count, 'página capturada', 'páginas capturadas')}. Pode virar a folha.`;
  } catch (e) { console.error(e); toast('A foto não saiu. Tente de novo.', { error: true }); }
  if (my === session) { shot.disabled = false; shot.focus({ preventScroll: true }); }
});

torch.addEventListener('click', async () => {
  const on = torch.getAttribute('aria-pressed') !== 'true';
  try { await track.applyConstraints({ advanced: [{ torch: on }] }); torch.setAttribute('aria-pressed', String(on)); } catch { torch.hidden = true; }
});

done.addEventListener('click', () => dlg.close());
$('#camClose').addEventListener('click', () => dlg.close());
$('#camRetry').addEventListener('click', start);
$('#camNative').addEventListener('click', () => { handlers.onNative(); dlg.close(); });
dlg.addEventListener('close', () => { stop(); handlers?.onClose(count); });

// O iPhone corta a câmera quando o app vai para segundo plano.
document.addEventListener('visibilitychange', () => {
  if (!dlg.open) return;
  if (document.hidden) stop(); else start();
});

export function openCamera(h) {
  handlers = h; count = 0; updateCount();
  $('#camLast').replaceChildren();
  dlg.showModal();
  start();
}
