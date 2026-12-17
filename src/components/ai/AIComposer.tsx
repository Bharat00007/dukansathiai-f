import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Icon } from '@/components/ui/Icon';
import { aiApi } from '@/services/erpService';
import { cx } from '@/utils/format';
import { toWav16k } from '@/utils/wav';
import s from './AIComposer.module.css';

const ACCEPT = '.xlsx,.xls,.csv,.pdf,.jpg,.jpeg,.png,image/*';
const MAX_SECONDS = 120;

interface AIComposerProps {
  placeholder?: string;
  onSend?: (text: string) => void;
  onFiles?: (files: File[]) => void;
  busy?: boolean;
  autoListen?: boolean;
  autoPick?: boolean;
  /** The server can turn recordings into text (POST /ai/audio/transcribe). Otherwise the browser's own speech typing is used. */
  serverVoice?: boolean;
  /** Hide the file chips (e.g. in document chats). */
  showChips?: boolean;
  /** A message that could not be sent: put back in the box so it isn't lost (n changes on each failure). */
  restore?: { text: string; n: number } | null;
}

/* Browser speech recognition (Chrome/Edge): the fallback when the server has no speech service. */
type Recognition = { lang: string; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const SpeechCtor = (): (new () => Recognition) | undefined => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
const LANG: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };
const SPOKEN: { k: string; l: string }[] = [{ k: '', l: 'Auto' }, { k: 'en', l: 'English' }, { k: 'hi', l: 'हिंदी' }, { k: 'mr', l: 'मराठी' }];

/* idle → recording → transcribing → idle (text in the box); "failed" keeps the recording so it can be tried again. */
type Voice = 'idle' | 'starting' | 'recording' | 'transcribing' | 'failed';

const pickMime = () => {
  const MR = typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MR?.isTypeSupported?.(t)) ?? '';
};

/** Plain words for why the microphone could not be opened. */
const micProblem = (e: unknown) => {
  const n = (e as { name?: string }).name ?? '';
  if (!window.isSecureContext) return 'The microphone only works on a secure (https) page.';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Microphone is blocked. Allow it from the lock icon next to the web address, then tap the mic again.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No microphone was found on this device.';
  if (n === 'NotReadableError' || n === 'AbortError') return 'The microphone is being used by another app. Close it and try again.';
  return 'Couldn’t start the microphone. Please try again.';
};

/** The UI language picks the spoken language only for Marathi: the server's auto-detect hears English and Hindi itself. */
const defaultSpoken = () => (document.documentElement.lang === 'mr' ? 'mr' : '');

export function AIComposer({ placeholder = 'Tell AI Sathi what to do, or drop a file here…', onSend, onFiles, busy = false, autoListen = false, autoPick = false, serverVoice = false, showChips = true, restore = null }: AIComposerProps) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const [voice, setVoice] = useState<Voice>('idle');
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [spoken, setSpoken] = useState(defaultSpoken);
  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const cancelled = useRef(false);
  const inflight = useRef<AbortController | null>(null);
  const alive = useRef(true);

  /** Turns the microphone off (the browser's recording light goes out). */
  const stopStream = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; window.clearInterval(timer.current); };
  const dropClip = () => setClip((c) => { if (c) URL.revokeObjectURL(c.url); return null; });

  const addText = (said: string) => {
    setText((t) => (t ? `${t} ${said}` : said));
    setVoiceNote('Check the text, change anything, then press send.');
    setTimeout(() => area.current?.focus(), 0);
  };

  /* Fallback when the server has no speech service: the browser's own speech typing (Chrome, Edge, Safari). */
  const browserVoice = () => {
    if (listening) { rec.current?.stop(); return; }
    const Ctor = SpeechCtor();
    if (!Ctor) { setVoiceNote('Voice typing isn’t available in this browser. Please type your message, or use your keyboard’s mic.'); return; }
    const r = new Ctor();
    r.lang = LANG[spoken || document.documentElement.lang] ?? 'hi-IN';
    r.interimResults = false;
    let heard = false, failed = false;
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0]?.transcript ?? '').join(' ').trim();
      if (said) { heard = true; addText(said); }
    };
    r.onerror = (e) => {
      failed = true;
      setVoiceNote(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone is blocked. Allow it from the lock icon next to the web address, then tap the mic again.'
        : e.error === 'network' ? 'Voice typing needs the internet. Check your connection and try again.'
        : e.error === 'audio-capture' ? 'No microphone was found on this device.'
        : e.error === 'aborted' ? '' : 'I couldn’t hear any words. Please try again.');
    };
    r.onend = () => { setListening(false); if (!heard && !failed) setVoiceNote('I couldn’t hear any words. Please try again.'); };
    rec.current = r;
    setVoiceNote('');
    try { r.start(); setListening(true); } catch { setVoiceNote('Couldn’t start voice typing. Please try again.'); }
  };

  /** Sends the recording to the server's speech service; the words go into the box. Nothing is sent to the AI. */
  const transcribe = async (blob: Blob) => {
    inflight.current?.abort();
    const ac = new AbortController();
    inflight.current = ac;
    setVoice('transcribing');
    setVoiceNote('');
    try {
      const out = await aiApi.transcribe(await toWav16k(blob), spoken || undefined, ac.signal);
      if (!alive.current || ac.signal.aborted) return;
      const said = out.text.trim();
      if (!said) { setVoice('failed'); setVoiceNote('I couldn’t hear any words. Speak a little louder and try again.'); return; }
      addText(said);
      dropClip();
      setVoice('idle');
    } catch (e) {
      if (!alive.current || ac.signal.aborted) return;
      setVoice('failed');
      setVoiceNote((e as { message?: string }).message ?? 'Couldn’t turn the recording into text.');
    } finally {
      if (inflight.current === ac) inflight.current = null;
    }
  };

  const startRecording = async () => {
    setVoiceNote('');
    dropClip();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (SpeechCtor()) { browserVoice(); return; }
      setVoiceNote(window.isSecureContext ? 'This browser can’t record audio. Please type your message.' : 'The microphone only works on a secure (https) page.');
      return;
    }
    setVoice('starting');
    let ms: MediaStream;
    try {
      ms = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch (e) {
      setVoice('idle');
      setVoiceNote(micProblem(e));
      return;
    }
    if (!alive.current) { ms.getTracks().forEach((t) => t.stop()); return; }
    stream.current = ms;
    const mime = pickMime();
    let r: MediaRecorder;
    try { r = new MediaRecorder(ms, mime ? { mimeType: mime } : undefined); } catch { stopStream(); setVoice('idle'); setVoiceNote('This browser can’t record audio. Please type your message.'); return; }
    const parts: Blob[] = [];
    cancelled.current = false;
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onerror = () => { if (r.state !== 'inactive') r.stop(); else stopStream(); };
    r.onstop = () => {
      stopStream();
      if (!alive.current) return;
      if (cancelled.current) { setVoice('idle'); setVoiceNote(''); return; }
      const blob = new Blob(parts, { type: r.mimeType || mime || 'audio/webm' });
      if (blob.size < 1000) { setVoice('idle'); setVoiceNote('That was too short. Hold on a moment longer and speak.'); return; }
      setClip({ blob, url: URL.createObjectURL(blob) });
      void transcribe(blob);
    };
    // The microphone was taken away (a phone call, unplugged headset, permission revoked): keep what was recorded.
    ms.getAudioTracks().forEach((t) => { t.onended = () => { if (r.state === 'recording') r.stop(); }; });
    recorder.current = r;
    r.start(250);
    setSeconds(0);
    setVoice('recording');
    const t0 = Date.now();
    timer.current = window.setInterval(() => {
      const sec = Math.floor((Date.now() - t0) / 1000);
      setSeconds(sec);
      if (sec >= MAX_SECONDS && r.state !== 'inactive') r.stop();
    }, 250);
  };

  const stopRecording = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); };
  const cancelRecording = () => { cancelled.current = true; if (recorder.current?.state === 'recording') recorder.current.stop(); else stopStream(); };
  const discard = () => { inflight.current?.abort(); dropClip(); setVoice('idle'); setVoiceNote(''); };

  const micClick = () => {
    if (!serverVoice) { browserVoice(); return; }
    if (voice === 'recording') stopRecording();
    else if (voice === 'idle' || voice === 'failed') void startRecording();
  };

  useEffect(() => {
    alive.current = true;
    if (autoListen) micClick();
    if (autoPick) fileInput.current?.click();
    // Leaving the page (or the tab going to the background on a phone) stops the microphone.
    const hidden = () => { if (document.visibilityState === 'hidden') { if (recorder.current?.state === 'recording') recorder.current.stop(); rec.current?.stop(); } };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      alive.current = false;
      document.removeEventListener('visibilitychange', hidden);
      rec.current?.stop();
      cancelled.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stopStream();
      inflight.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  useEffect(() => { if (restore?.text) setText((t) => t || restore.text); }, [restore]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    onSend?.(text.trim());
    setText('');
    setVoiceNote('');
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) onFiles?.(Array.from(e.dataTransfer.files));
  };

  const recording = voice === 'recording' || listening;
  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div
      className={cx(s.wrap, dragging && s.dragging)}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
    >
      <form className={s.inner} onSubmit={submit}>
        <div className={s.box}>
          {voice === 'failed' && clip && (
            <div className={s.voiceBox} role="group" aria-label="Your recording">
              <audio className={s.audio} src={clip.url} controls preload="metadata" />
              <div className={s.voiceRow}>
                <label className={s.spoken}>
                  <span className="sr-only">Language spoken</span>
                  <select value={spoken} onChange={(e) => setSpoken(e.target.value)}>
                    {SPOKEN.map((x) => <option key={x.k} value={x.k}>{x.l}</option>)}
                  </select>
                </label>
                <button type="button" className={s.vBtn} onClick={discard}><Icon name="trash" size={16} />Discard</button>
                <button type="button" className={s.vBtn} onClick={() => void startRecording()}><Icon name="mic" size={16} />Record again</button>
                <button type="button" className={cx(s.vBtn, s.vMain)} onClick={() => void transcribe(clip.blob)}><Icon name="check" size={16} />Try again</button>
              </div>
            </div>
          )}
          <label htmlFor="aiask" className="sr-only">Message AI Sathi</label>
          <textarea ref={area} id="aiask" rows={2} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(min-width: 900px)').matches) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          <div className={s.row}>
            {onFiles && (
              <>
                <button type="button" className={s.upload} onClick={() => fileInput.current?.click()}>
                  <Icon name="paperclip" size={18} />Upload file
                </button>
                <input
                  ref={fileInput} type="file" accept={ACCEPT} multiple hidden
                  onChange={(e) => { if (e.target.files) onFiles?.(Array.from(e.target.files)); e.target.value = ''; }}
                />
              </>
            )}
            {showChips && onFiles && (
              <>
                <span className={cx(s.chip, s.chipGreen)}>Excel</span>
                <span className={cx(s.chip, s.chipGreen)}>CSV</span>
                <span className={cx(s.chip, s.chipRed)}>PDF / Invoice</span>
                <span className={cx(s.chip, s.chipBlue)}>Photo</span>
              </>
            )}
            <span className={s.spacer} />
            {voice === 'recording' && (
              <span role="status" className={s.listening}><span className={s.recDot} />Recording {mmss} · tap ■ to stop
                <button type="button" className={s.cancelRec} onClick={cancelRecording}>Cancel</button>
              </span>
            )}
            {voice === 'starting' && <span role="status" className={s.listening}>Opening the microphone…</span>}
            {voice === 'transcribing' && <span role="status" className={s.listening}>Turning your voice into text…</span>}
            {listening && <span role="status" className={s.listening}>Listening… speak in Hindi, Marathi or English</span>}
            {!recording && voice !== 'transcribing' && voiceNote && <span role="status" className={s.listening}>{voiceNote}</span>}
            <button type="button" aria-label={recording ? 'Stop recording' : 'Speak to AI Sathi'} aria-pressed={recording}
              className={cx(s.mic, recording && s.micOn)} onClick={micClick} disabled={voice === 'starting' || voice === 'transcribing'}>
              <Icon name={recording ? 'stop' : 'mic'} />
            </button>
            <button type="submit" aria-label="Send" className={s.send} disabled={busy || voice === 'recording' || voice === 'transcribing'}><Icon name="send" strokeWidth={2.2} /></button>
          </div>
        </div>
        {onFiles && <p className={s.hint}>Drag &amp; drop Excel, CSV, PDF or photos anywhere here · AI Sathi asks before changing anything</p>}
      </form>
    </div>
  );
}
