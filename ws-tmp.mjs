import { chromium } from '@playwright/test';
const [wav, channel] = process.argv.slice(2);
const b = await chromium.launch({ channel, args: ['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',`--use-file-for-fake-audio-capture=${wav}`] });
const ctx = await b.newContext({ permissions: ['microphone'] });
const p = await ctx.newPage();
await p.goto('https://dukansathiai.netlify.app/');
const out = await p.evaluate(() => new Promise((res) => {
  const C = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!C) return res('no SpeechRecognition');
  const r = new C(); r.lang = 'en-IN'; const log = [];
  r.onstart = () => log.push('start'); r.onaudiostart = () => log.push('audiostart');
  r.onresult = (e) => log.push('result:' + e.results[0][0].transcript);
  r.onerror = (e) => log.push('error:' + e.error);
  r.onend = () => res(log.concat('end').join(' | '));
  r.start(); setTimeout(() => res(log.concat('timeout').join(' | ')), 15000);
}));
console.log(channel, out); await b.close();
