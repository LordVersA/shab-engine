import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, spring, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig, getInputProps, getRemotionEnvironment } from 'remotion';
import { init } from './stage.js';
import { W, H } from './util.js';
// full-screen overlays a video adds: OVERLAYS.name = ({ p, color }) => ..., used by a shot's `overlay: 'name'` (p = 0-1 over the shot)
export const OVERLAYS = {};
// motion-blur samples per frame: when rendering, picked per frame from the on-screen motion (E.scan: 1 when still, up to 6); 1 in the studio.
// --props='{"mb":1}' forces a count (fast drafts); a shot's own sh.mb wins. --props='{"qa":1}' = QA draft (tools/qa.sh): labels + flag markers, report in the log
const IP = getInputProps(), MB = IP.mb ?? (getRemotionEnvironment().isRendering ? null : 1), QA = !!IP.qa;
const THUMB = IP.thumb; // --props='{"thumb":["Title","badge"]}' = thumbnail still (tools/yt_upload.py): title card held on, no captions
const HALTON = [[.5, .333], [.25, .667], [.75, .111], [.125, .444], [.625, .778], [.375, .222], [.875, .556], [.0625, .889]];
let ACCENT_COLOR, DIR = 'rtl'; // set per video by <Video ep> (DIR: 'ltr' for the English versions)
// sound effects (public/sfx, CC0: Kenney Impact Sounds + RPG Audio, OpenGameArt); n picks a variant so repeats don't sound identical
const VAR = (base, k, pad = 3) => n => `sfx/${base}${String(((n % k) + k) % k).padStart(pad, '0')}.ogg`;
const SFX = { dirt: VAR('footstep', 10, 2), wood: VAR('footstep_wood_', 5), concrete: VAR('footstep_concrete_', 5), grass: VAR('footstep_grass_', 5),
  punch: VAR('impactPunch_heavy_', 5), fall: VAR('impactSoft_heavy_', 5), thud: VAR('impactWood_heavy_', 5), metal: VAR('impactMetal_light_', 5), cloth: n => `sfx/cloth${(n % 4) + 1}.ogg` };
const STEP_VOL = .45;
const SfxAt = ({ f, src, vol }) => <Sequence from={f} layout="none"><Audio src={staticFile(src)} volume={vol} /></Sequence>;

const FONT = `@font-face{font-family:Vazirmatn;font-weight:500;src:url(${staticFile('fonts/vazirmatn-arabic-500-normal.woff2')})}
@font-face{font-family:Vazirmatn;font-weight:800;src:url(${staticFile('fonts/vazirmatn-arabic-800-normal.woff2')})}
${[500, 800].map(w => `@font-face{font-family:Vazirmatn;font-weight:${w};unicode-range:U+0000-024F,U+2000-206F,U+20AC,U+2122;src:url(${staticFile(`fonts/vazirmatn-latin-${w}-normal.woff2`)})}`).join('\n')}`; // Latin glyphs (English versions)

let engine; // shared across shots; one WebGL renderer for the whole video
const ready = new Set(); // sets that are built and loaded
function useEngine(sets) {
  const [e, setE] = useState(sets.every(k => ready.has(k)) ? engine : undefined);
  useEffect(() => {
    if (e) return;
    const h = delayRender('three.js sets');
    init(staticFile('assets/')).then(async x => { await x.need(sets); sets.forEach(k => ready.add(k)); engine = x; setE(x); continueRender(h); }).catch(cancelRender);
  }, [e]);
  return e;
}

// Story sets carry their own grade; the old sets borrow it from the storyboard shot that uses the same set + camera.
const postFor = (E, sh) => E.SETS[sh.set].post || (E.SHOTS.find(s => s.set === sh.set && s.cam === sh.cam && !s.extra) || E.SHOTS.find(s => s.set === sh.set)).post;

function Shot({ sh, globalFrom, idx }) {
  const E = useEngine([sh.set]), ref = useRef(), frame = useCurrentFrame(), { fps } = useVideoConfig();
  const scan = useMemo(() => {
    if (!E) return null; const r = E.scan(sh, fps, globalFrom);
    if (QA) console.log('QA ' + JSON.stringify({ i: idx, from: globalFrom, dur: sh.dur, set: sh.set, cam: sh.cam, beat: sh.beat, mb: r.mb, qa: r.qa }));
    return r;
  }, [E]);
  useLayoutEffect(() => {
    if (!E || !scan) return;
    // motion blur: average n renders spread over a 180° shutter (half a frame), each jittered sub-pixel (= anti-aliasing too)
    const n = sh.mb ?? MB ?? scan.mb[frame] ?? 6, post = postFor(E, sh), ctx = ref.current.getContext('2d');
    for (let i = 0; i < n; i++) {
      const f = frame + (n > 1 ? (i / (n - 1) - .5) * .5 : 0), v = E.view({ ...sh, post, lt: f / fps, lp: f / sh.dur }, ctx);
      E.draw(v, 1 + (globalFrom + f) / fps, { i, grainT: 1 + (globalFrom + frame) / fps, jitter: n > 1 ? [HALTON[i % 8][0] - .5, HALTON[i % 8][1] - .5] : null }); // t starts at 1 s
    }
  }, [E, frame, scan]);
  // footsteps found by the engine + the shot's own effects: sfx: [[seconds, name, volume]]
  const steps = sh.steps !== false && scan?.steps || [], ground = E?.SETS[sh.set].ground || 'dirt';
  const Overlay = sh.overlay && OVERLAYS[sh.overlay];
  if (sh.overlay && !Overlay) throw new Error(`unknown overlay '${sh.overlay}'`);
  const titleEnd = sh.titleDur ? Math.round(sh.titleDur * fps) : sh.dur, titleOn = THUMB || sh.title && frame < titleEnd; // titleDur (s): the card, then captions
  return (
    <AbsoluteFill>
      <canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
      {steps.map((x, i) => <SfxAt key={'st' + i} f={x.f} src={SFX[ground](i + globalFrom)} vol={x.vol * STEP_VOL} />)}
      {(sh.sfx || []).map(([at, name, vol = .8], i) => <SfxAt key={'fx' + i} f={Math.round(at * fps)} src={SFX[name] ? SFX[name](i + globalFrom) : name} vol={vol} />)}
      {sh.myopia && <Myopia m={sh.myopia} lt={frame / fps} />}
      {sh.tag && frame / fps < sh.tag[3] && <div dir={DIR} style={{ position: 'absolute', left: sh.tag[1], top: sh.tag[2], padding: '8px 30px', borderRadius: 14, background: '#f2ead8', color: '#1e1a16', fontFamily: 'Vazirmatn', fontWeight: 800, fontSize: 54, boxShadow: '0 8px 30px #0008' }}>{sh.tag[0]}</div>}
      {Overlay && <Overlay p={frame / sh.dur} color={ACCENT_COLOR} />}
      {titleOn && <TitleCard t={THUMB || sh.title} f={THUMB ? 40 : frame} fps={fps} dur={THUMB ? 1e9 : titleEnd} />}
      {QA && scan && <QaLabel sh={sh} idx={idx} f={frame} scan={scan} />}
    </AbsoluteFill>
  );
}

// near-sighted view: the frame is blurred except inside an almond lens. m = { blur, open, rim, y, dark }: numbers or [[s, value], ...] keyframes.
// open 0-1 = how much of the lens is clear, rim = lens size (1 = frame width; none = no lens), y = its offset (px)
function Myopia({ m, lt }) {
  const v = (k, d) => { const x = m[k]; if (x === undefined || !Array.isArray(x)) return x ?? d; return interpolate(lt, x.map(p => p[0]), x.map(p => p[1]), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: u => u * u * (3 - 2 * u) }); };
  const blur = v('blur', 0), open = v('open', 0), rim = v('rim', 0), dark = v('dark', 0), cx = W / 2, cy = 800 + v('y', 0);
  const path = k => Array.from({ length: 73 }, (_, i) => { const a = i / 72 * 2 * Math.PI, n = Math.sin(a), w = 500 * rim * k; return `${i ? 'L' : 'M'}${(cx + w * Math.cos(a)).toFixed(1)} ${(cy + .76 * w * Math.sign(n) * Math.abs(n) ** 1.35).toFixed(1)}`; }).join(' ') + 'Z';
  return (
    <AbsoluteFill>
      {blur > .3 && <div style={{ position: 'absolute', inset: 0, backdropFilter: `blur(${blur}px) saturate(1.1)`, clipPath: rim && open > .01 ? `path(evenodd, "M0 0H${W}V${H}H0Z ${path(open)}")` : undefined }} />}
      {rim > 0 && rim < 3.4 && <svg width={W} height={H} style={{ position: 'absolute', inset: 0, filter: 'blur(1.5px) drop-shadow(0 10px 24px #0009)' }}><path d={path(1)} fill={open < .99 ? 'rgba(255,244,220,.05)' : 'none'} stroke="#2a1810" strokeWidth={44 * rim} /><path d={path(1.012)} fill="none" stroke="#8a5a34" strokeWidth={9 * rim} opacity=".8" /></svg>}
      {dark > 0 && <AbsoluteFill style={{ background: `rgba(16,12,14,${dark})` }} />}
    </AbsoluteFill>
  );
}

// QA draft overlay: shot / frame / samples at the top, a red ring + note on every flag (shown for 6 frames)
function QaLabel({ sh, idx, f, scan }) {
  const box = { position: 'absolute', fontFamily: 'Menlo, monospace', fontWeight: 700, color: '#fff', background: '#000c', padding: '6px 14px', borderRadius: 10 };
  return (
    <AbsoluteFill>
      <div style={{ ...box, left: 20, top: 20, fontSize: 44 }}>#{idx} {sh.set}/{sh.cam} {sh.beat || ''} f{f} mb{scan.mb[f]}</div>
      {scan.qa.filter(q => f >= q.f && f < q.f + 6).map((q, i) => <div key={i}>
        <div style={{ position: 'absolute', left: q.x * W - 70, top: q.y * H - 70, width: 140, height: 140, border: '8px solid #ff2020', borderRadius: '50%' }} />
        {i < 6 && <div style={{ ...box, left: 20, top: 90 + i * 62, fontSize: 40, color: '#ff8080' }}>{i < 5 ? q.what : '+ more (report.txt)'}</div>}</div>)}
    </AbsoluteFill>
  );
}

// Title card: big bold title + a red warning badge (e.g. «بر اساس واقعیت»); slams in, holds, fades
function TitleCard({ t: [title, badge, warn = true], f, fps, dur }) {
  const k = spring({ frame: f, fps, config: { damping: 13, stiffness: 140 } }), b = spring({ frame: f - 10, fps, config: { damping: 12, stiffness: 160 } });
  const out = interpolate(f, [dur - 8, dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), pulse = .75 + .25 * Math.sin(f / 4);
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,${.55 * out}), rgba(0,0,0,${.2 * out}) 70%)`, opacity: out }}>
      <div dir={DIR} style={{ fontFamily: 'Vazirmatn', fontWeight: 800, fontSize: 150, lineHeight: 1.15, color: '#fff6e6', textAlign: 'center', maxWidth: 980,
        transform: `scale(${1.25 - .25 * k})`, opacity: k, textShadow: `0 6px 30px rgba(0,0,0,.95), 0 0 60px ${ACCENT_COLOR}88` }}>{title}</div>
      <div dir={DIR} style={{ marginTop: 50, display: 'flex', alignItems: 'center', gap: 22, padding: '18px 44px', borderRadius: 999, background: 'rgba(30,4,4,.82)',
        border: `5px solid ${ACCENT_COLOR}`, boxShadow: `0 0 ${40 * pulse}px ${ACCENT_COLOR}cc`, transform: `scale(${b})`, fontFamily: 'Vazirmatn', fontWeight: 800, fontSize: 76, color: '#fff' }}>
        {warn && <svg width="78" height="70" viewBox="0 0 24 22"><path d="M12 1 L23 21 H1 Z" fill={ACCENT_COLOR} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" /><rect x="11" y="7" width="2" height="7.5" rx="1" fill="#fff" /><circle cx="12" cy="17.6" r="1.25" fill="#fff" /></svg>}
        {badge}
      </div>
    </AbsoluteFill>
  );
}

// Captions: one glass panel over the whole video. It stays on screen, eases its size from sentence to sentence, and the text crossfades inside it.
// Words light up as they are spoken; a hairline draws itself under the sentence. The hook has no panel, only bigger type at the top.
const FS = 56, LH = 1.62, PAD = [46, 24], HOOK_FS = 92;
const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };
let CTX; const textW = (t, fs, wt) => { CTX ||= document.createElement('canvas').getContext('2d'); CTX.font = `${wt} ${fs}px Vazirmatn`; return CTX.measureText(t).width; };
// one or two lines, as equal as possible
function layout(words, fs, wt, max) {
  const w = (a, b) => textW(words.slice(a, b).map(x => x.w).join(' '), fs, wt), n = words.length;
  if (w(0, n) <= max || n < 2) return { lines: [words], w: w(0, n) };
  let best = [1e9, 1]; for (let i = 1; i < n; i++) { const m = Math.max(w(0, i), w(i, n)), s = m + (/[،؛:….,;!?؟]$/.test(words[i - 1].w) && m <= max ? -240 : 0); if (s < best[0]) best = [s, i]; } // a break at punctuation wins
  const i = best[1]; return { lines: [words.slice(0, i), words.slice(i)], w: Math.max(w(0, i), w(i, n)) };
}
function captionList(tl, fps) {
  const L = tl.flatMap(sh => sh.chunks.map((c, ci) => ({ sh, big: !!sh.hook, end: sh.from + c.from + c.dur,
    in: Math.max(ci ? sh.from + c.from - 4 : sh.from - 6 + (sh.title ? 7 : 0), sh.from + (sh.title ? (sh.titleDur ? Math.round(sh.titleDur * fps) : sh.dur) : 0)),
    words: (c.words || c.text.split(' ').map((w, i) => ({ w, at: i * 4 }))).map(w => ({ w: w.w, at: sh.from + c.from + w.at })) }))).filter(c => c.in < c.end);
  L.forEach((c, i) => { const n = L[i + 1]; c.linked = !!n && n.big === c.big && n.in - c.end <= 16; c.out = c.linked ? n.in : Math.min(c.end + 6, n ? n.in : 1e9);
    Object.assign(c, layout(c.words, c.big ? HOOK_FS : FS, c.big ? 800 : 500, c.big ? 900 : 780)); c.h = c.lines.length * FS * LH; });
  return L;
}
function CapText({ c, f, a, y, blur }) {
  const accent = c.sh.horror ? '#ff5a4a' : ACCENT_COLOR, fs = c.big ? HOOK_FS : FS; let k = 0;
  return (
    <div dir={DIR} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', opacity: a, transform: `translateY(${y}px)`, filter: blur > .1 ? `blur(${blur}px)` : undefined,
      fontFamily: 'Vazirmatn', fontWeight: c.big ? 800 : 500, fontSize: fs, lineHeight: c.big ? 1.35 : LH }}>
      {c.lines.map((l, i) => <div key={i} style={{ whiteSpace: 'pre' }}>{l.map((w, j) => {
        const n = k, nx = c.words[++k], held = c.words.slice(0, n).some(x => x.w.endsWith('…')), said = ease((f - w.at + 3) / 7), hot = c.sh.verse ? 1 : said * (nx ? 1 - ease((f - nx.at + 2) / 9) : 1);
        return <span key={j} style={{ opacity: held ? said : .42 + .58 * said, // words after «…» stay hidden until spoken (a reveal)
          color: `color-mix(in srgb, color-mix(in srgb, ${accent} 72%, white) ${Math.round(hot * 100)}%, #fbf4ea)`,
          textShadow: `0 2px ${c.big ? 26 : 12}px rgba(0,0,0,${c.big ? .85 : .55})` }}>{w.w}{j < l.length - 1 ? ' ' : ''}</span>; })}</div>)}
    </div>
  );
}
function Captions({ tl }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), [ok, setOk] = useState(false);
  useEffect(() => { const h = delayRender('caption font'); Promise.all([500, 800].flatMap(w => ['سلام', 'Hello'].map(t => document.fonts.load(`${w} 56px Vazirmatn`, t)))).then(() => { setOk(true); continueRender(h); }).catch(cancelRender); }, []);
  const L = useMemo(() => ok ? captionList(tl, fps) : [], [ok, tl, fps]), i = L.findIndex(c => f >= c.in && f < c.out), c = L[i];
  if (!c) return null;
  const p = i > 0 && L[i - 1].linked ? L[i - 1] : null, k = ease((f - c.in) / 11), end = c.linked ? 1 : 1 - ease((f - c.out + 7) / 7), tin = ease((f - c.in - (p ? 3 : 0)) / 10), tout = p ? 1 - ease((f - c.in) / 7) : 0;
  const texts = <>{tout > 0 && <CapText c={p} f={f} a={tout} y={-14 * (1 - tout)} blur={7 * (1 - tout)} />}<CapText c={c} f={f} a={tin} y={16 * (1 - tin)} blur={7 * (1 - tin)} /></>;
  if (c.big) return <AbsoluteFill style={{ opacity: end }}><div style={{ position: 'absolute', left: 0, right: 0, top: 290, height: 300 }}>{texts}</div></AbsoluteFill>;
  const accent = c.sh.horror ? '#ff5a4a' : ACCENT_COLOR, mix = (a, b) => p ? a + (b - a) * k : b, w = mix(p?.w, c.w) + 2 * PAD[0], h = mix(p?.h, c.h) + 2 * PAD[1], show = (p ? 1 : k) * end;
  const t0 = c.words[0].at, prog = Math.min(1, Math.max(0, (f - t0) / Math.max(1, c.end - 4 - t0))), rtl = DIR === 'rtl';
  return (
    <AbsoluteFill style={{ opacity: show }}>
      <div style={{ position: 'absolute', left: (W - w) / 2, top: H - 560 - h / 2, width: w, height: h, borderRadius: 30, overflow: 'hidden', transform: p ? undefined : `translateY(${14 * (1 - k)}px)`,
        background: `linear-gradient(160deg, ${c.sh.horror ? 'rgba(34,8,8,.66), rgba(12,3,3,.56)' : 'rgba(30,24,34,.60), rgba(9,7,11,.54)'})`, backdropFilter: 'blur(22px) saturate(1.3)' }}>
        {texts}
        <div style={{ position: 'absolute', bottom: 0, height: 4, width: `${prog * 100}%`, [rtl ? 'right' : 'left']: 0, background: `linear-gradient(${rtl ? 270 : 90}deg, ${accent}00, ${accent})`, boxShadow: `0 0 14px ${accent}` }} />
        <div style={{ position: 'absolute', inset: 0, borderRadius: 30, padding: 2, background: `linear-gradient(150deg, rgba(255,255,255,.34), rgba(255,255,255,.05) 45%, ${accent}77)`, WebkitMask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)', mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)' }} />
      </div>
    </AbsoluteFill>
  );
}

const runs = tl => tl.reduce((r, sh) => { const l = r[r.length - 1]; if (l && l[2] === sh.set && l[0] + l[1] === sh.from) l[1] += sh.dur; else r.push([sh.from, sh.dur, sh.set]); return r; }, []);

export const Video = ({ tl, ep: { VO, MUSIC, ACCENT_COLOR: color, LANG } }) => {
  ACCENT_COLOR = color; DIR = LANG === 'en' ? 'ltr' : 'rtl'; globalThis.LANG = LANG; // before init: the sets' labels read it
  const E = useEngine([...new Set(tl.map(sh => sh.set))]);
  const { fps, durationInFrames: N } = useVideoConfig(), voEnd = Math.min(Math.round(VO.duration * fps), N - 28); // short tail: keep the envelope monotonic
  // music ducked under the voice, swells for the outro, fades out at the loop point
  // no VO (captions only): music carries the video at full level; VO.dips = [[seconds, length]] = the music drops out (held silence before a twist)
  const bed = VO.file ? VO.bed ?? .13 : .5, // VO.bed: per-video music level under the voice
    out = VO.file ? Math.max(.4, bed + .15) : .5, cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }; // outro still swells above a raised bed
  const dip = f => (VO.dips || []).reduce((k, [s, l]) => k * interpolate(f, [s * fps - 6, s * fps, (s + l) * fps, (s + l) * fps + 4], [1, .04, .04, 1], cl), 1);
  const music = f => interpolate(f, [0, 10, voEnd, voEnd + 12, N - 15, N - 1], [0, bed, bed, out, out, 0], cl) * dip(f);
  return (
  <AbsoluteFill style={{ background: '#000' }}>
    <style>{FONT}</style>
    {VO.file && <Audio src={staticFile(VO.file)} />}
    {MUSIC && <Audio src={staticFile(MUSIC)} volume={music} />}
    {E && runs(tl).flatMap(([from, dur, set], r) => Object.entries(E.SETS[set].amb || {}).map(([k, v]) => (
      <Sequence key={`amb${r}${k}`} from={from} durationInFrames={dur} layout="none">
        <Audio src={staticFile(`sfx/amb_${k}.mp3`)} loop volume={f => interpolate(f, [0, 12, dur - 12, dur], [0, v, v, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
      </Sequence>)))}
    {tl.map((sh, i) => (
      <Sequence key={i} from={sh.from} durationInFrames={sh.dur}><Shot sh={sh} globalFrom={sh.from} idx={i} /></Sequence>
    ))}
    {!THUMB && <Captions tl={tl} />}
  </AbsoluteFill>
  );
};
