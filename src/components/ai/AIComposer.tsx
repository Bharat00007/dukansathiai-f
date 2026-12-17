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

type Voice = 'idle' | 'recording' | 'preview' | 'sending';

const pickMime = () => {
  const MR = typeof MediaRecorder !== 'undefined' ? MediaRecorder : undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MR?.isTypeSupported?.(t)) ?? '';
};

export function AIComposer({ placeholder = 'Tell AI Sathi what to do, or drop a file here…', onSend, onFiles, busy = false, autoListen = false, autoPick = false, serverVoice = false, showChips = true, restore = null }: AIComposerProps) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const [voice, setVoice] = useState<Voice>('idle');
  const [seconds, setSeconds] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [spoken, setSpoken] = useState(() => (['en', 'hi', 'mr'].includes(document.documentElement.lang) ? '' : ''));
  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const stopStream = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; window.clearInterval(timer.current); };
  const dropClip = () => setClip((c) => { if (c) URL.revokeObjectURL(c.url); return null; });

  const browserVoice = () => {
    if (listening) { rec.current?.stop(); return; }
    const Ctor = SpeechCtor();
    if (!Ctor) { setVoiceNote('Voice typing works in Chrome or Edge. Please type your message here.'); return; }
    const r = new Ctor();
    r.lang = LANG[document.documentElement.lang] ?? 'hi-IN';
    r.interimResults = false;
    r.onresult = (e) => {
      const said = Array.from(e.results).map((x) => x[0]?.transcript ?? '').join(' ');
      setText((t) => (t ? `${t} ${said}` : said));
    };
    r.onerror = (e) => setVoiceNote(e.error === 'not-allowed' ? 'Please allow the microphone to speak to AI Sathi.' : 'Didn’t catch that. Please try again.');
    r.onend = () => setListening(false);
    rec.current = r;
    setVoiceNote('');
    setListening(true);
    r.start();
  };

  const startRecording = async () => {
    setVoiceNote('');
    dropClip();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { browserVoice(); return; }
    let ms: MediaStream;
    try {
      ms = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setVoiceNote('Please allow the microphone to speak to AI Sathi.');
      return;
    }
    stream.current = ms;
    const mime = pickMime();
    const r = new MediaRecorder(ms, mime ? { mimeType: mime } : undefined);
    const parts: Blob[] = [];
    r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => {
      stopStream();
      const blob = new Blob(parts, { type: r.mimeType || mime || 'audio/webm' });
      if (blob.size < 1000) { setVoice('idle'); setVoiceNote('That was too short. Hold on a moment longer and speak.'); return; }
      setClip({ blob, url: URL.createObjectURL(blob) });
      setVoice('preview');
    };
    recorder.current = r;
    r.start(250);
    setSeconds(0);
    setVoice('recording');
    const t0 = Date.now();
    timer.current = window.setInterval(() => {
      const sec = Math.floor((Date.now() - t0) / 1000);
      setSeconds(sec);
      if (sec >= MAX_SECONDS) r.state !== 'inactive' && r.stop();
    }, 250);
  };

  const stopRecording = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); };

  const discard = () => { dropClip(); setVoice('idle'); };

  const useClip = async () => {
    if (!clip) return;
    setVoice('sending');
    setVoiceNote('');
    try {
      const out = await aiApi.transcribe(await toWav16k(clip.blob), spoken || undefined);
      const said = out.text.trim();
      if (!said) { setVoiceNote('I couldn’t hear any words. Please try again.'); setVoice('preview'); return; }
      setText((t) => (t ? `${t} ${said}` : said));
      dropClip();
      setVoice('idle');
      setVoiceNote('Check the text, change anything, then press send.');
      setTimeout(() => area.current?.focus(), 0);
    } catch (e) {
      setVoiceNote((e as { message?: string }).message ?? 'Couldn’t turn the recording into text.');
      setVoice('preview');
    }
  };

  const micClick = () => {
    if (!serverVoice) { browserVoice(); return; }
    if (voice === 'recording') stopRecording();
    else if (voice === 'idle') void startRecording();
  };

  useEffect(() => {
    if (autoListen) micClick();
    if (autoPick) fileInput.current?.click();
    return () => { rec.current?.stop(); if (recorder.current?.state === 'recording') recorder.current.stop(); stopStream(); };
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
          {(voice === 'preview' || voice === 'sending') && clip && (
            <div className={s.voiceBox} role="group" aria-label="Your recording">
              <audio className={s.audio} src={clip.url} controls preload="metadata" />
              <div className={s.voiceRow}>
                <label className={s.spoken}>
                  <span className="sr-only">Language spoken</span>
                  <select value={spoken} onChange={(e) => setSpoken(e.target.value)} disabled={voice === 'sending'}>
                    {SPOKEN.map((x) => <option key={x.k} value={x.k}>{x.l}</option>)}
                  </select>
                </label>
                <button type="button" className={s.vBtn} onClick={discard} disabled={voice === 'sending'}><Icon name="trash" size={16} />Discard</button>
                <button type="button" className={s.vBtn} onClick={() => void startRecording()} disabled={voice === 'sending'}><Icon name="mic" size={16} />Re-record</button>
                <button type="button" className={cx(s.vBtn, s.vMain)} onClick={() => void useClip()} disabled={voice === 'sending'}>
                  {voice === 'sending' ? 'Turning into text…' : <><Icon name="check" size={16} />Use this</>}
                </button>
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
            {voice === 'recording' && <span role="status" className={s.listening}><span className={s.recDot} />Recording {mmss} · tap ■ to stop</span>}
            {listening && <span role="status" className={s.listening}>Listening… speak in Hindi, Marathi or English</span>}
            {!recording && voiceNote && <span role="status" className={s.listening}>{voiceNote}</span>}
            <button type="button" aria-label={voice === 'recording' ? 'Stop recording' : 'Speak to AI Sathi'} aria-pressed={recording}
              className={cx(s.mic, recording && s.micOn)} onClick={micClick} disabled={voice === 'preview' || voice === 'sending'}>
              <Icon name={voice === 'recording' ? 'stop' : 'mic'} />
            </button>
            <button type="submit" aria-label="Send" className={s.send} disabled={busy || voice === 'recording' || voice === 'sending'}><Icon name="send" strokeWidth={2.2} /></button>
          </div>
        </div>
        {onFiles && <p className={s.hint}>Drag &amp; drop Excel, CSV, PDF or photos anywhere here · AI Sathi asks before changing anything</p>}
      </form>
    </div>
  );
}
