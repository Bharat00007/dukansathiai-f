import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { form, Modal } from '@/components/ui/Modal';
import { PasswordField } from '@/components/ui/PasswordField';
import { authService } from '@/services/authService';
import { checkPassword, personalWords, type PasswordCheck } from '@/utils/passwordPolicy';
import { ErrorBanner, ErrorState, Loading } from '@/components/ui/States';
import { aiApi, erp } from '@/services/erpService';
import { useAuthStore } from '@/stores/authStore';
import type { Business, BusinessSettings } from '@/types/models';
import { cx, initials } from '@/utils/format';
import s from '../common/Screen.module.css';

const TYPES: Record<string, string> = { kirana_grocery: 'Kirana / Grocery', general_store: 'General Store', wholesale: 'Wholesale', medical_other: 'Medical / Other' };
const TOGGLES: [keyof BusinessSettings, string, string][] = [
  ['aiVoice', 'Voice input', 'Speak to AI Sathi in Hindi, Marathi or English'],
  ['aiReadFiles', 'Read Excel, PDF and photos', 'Let AI Sathi read files you upload'],
  ['aiDailyInsights', 'Daily tips', 'Low stock, udhaar and sales tips on the dashboard'],
  ['whatsappSummary', 'WhatsApp summary', 'Show a “Send on WhatsApp” summary after each bill'],
];
const PRINTERS: Record<string, string> = { thermal_3in: 'Thermal 3-inch (counter)', thermal_2in: 'Thermal 2-inch', a4: 'A4 paper' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Business profile, AI Sathi settings, bill settings, people and data export. */
export function BusinessProfilePage() {
  const qc = useQueryClient();
  const user = useAuthStore((st) => st.user);
  const isOwner = user?.role === 'owner';
  const b = useQuery({ queryKey: ['business'], queryFn: erp.business });
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const users = useQuery({ queryKey: ['users'], queryFn: erp.users, enabled: isOwner });
  const saveSettings = useMutation({ mutationFn: erp.updateSettings, onSuccess: (x) => syncBusiness(qc, x) });
  const remove = useMutation({ mutationFn: erp.removeUser, onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }) });
  const exportAll = useMutation({ mutationFn: erp.exportAll });

  if (b.isLoading) return <main className={s.main}><Loading /></main>;
  if (b.isError || !b.data) return <main className={s.main}><ErrorState error={b.error} onRetry={() => b.refetch()} /></main>;
  const x = b.data;
  const fy = fyRange(x.fyStartMonth);
  const addr = [x.address.line, x.address.city, x.address.state, x.address.pincode].filter(Boolean).join(', ');

  return (
    <main className={s.main}>
      <div className={s.top}>
        <div><h1>{x.name}</h1><p>{TYPES[x.type]}{x.address.city ? ` · ${x.address.city}` : ''}</p></div>
        {isOwner && <button type="button" className={cx(s.b, s.bLine)} onClick={() => setEditing(true)}>Edit details</button>}
      </div>

      <section className={s.panel}>
        <h2>Business details</h2>
        <div className={s.lines}>
          <div className={s.line}><span>Owner</span><strong>{user?.role === 'owner' ? user.name : '—'}</strong></div>
          <div className={s.line}><span>Mobile</span><strong>{x.mobile}</strong></div>
          <div className={s.line}><span>Address</span><strong>{addr || '—'}</strong></div>
          <div className={s.line}><span>Business type</span><strong>{TYPES[x.type]}</strong></div>
          <div className={s.line}><span>GST registration</span><strong>{x.gstRegistered && x.gstin ? `✓ Registered · ${x.gstin}` : 'Not registered'}</strong></div>
          <div className={s.line}><span>Financial year</span><strong>{fy}</strong></div>
        </div>
      </section>

      {isOwner && (
        <div className={s.row}>
          <section className={cx(s.panel, s.grow1)}>
            <h2>AI Sathi settings</h2>
            <div className={s.dl}><div className={s.dlName}><div>Always ask before changing records</div><div>AI Sathi shows a preview and waits for your Confirm. This can't be turned off.</div></div><span className={cx(s.pill, s.pGreen)}>Always on</span></div>
            {TOGGLES.map(([k, n, d]) => (
              <label key={k} className={s.dl}>
                <div className={s.dlName}><div>{n}</div><div>{d}</div></div>
                <input type="checkbox" style={{ width: 26, height: 26 }} checked={Boolean(x.settings[k])} disabled={saveSettings.isPending} onChange={(e) => saveSettings.mutate({ [k]: e.target.checked })} />
              </label>
            ))}
            <div className={form.field}>AI Sathi replies in
              <div className={form.chips}>
                {([['en', 'English'], ['hi', 'हिंदी'], ['mr', 'मराठी']] as const).map(([k, l]) => (
                  <button key={k} type="button" className={cx(form.chip, x.settings.aiReplyLanguage === k && form.chipOn)} onClick={() => saveSettings.mutate({ aiReplyLanguage: k })}>{l}</button>
                ))}
              </div>
              <span className={form.hint}>You can still type or speak in any of these</span>
            </div>
          </section>
          <BillSettings b={x} onSave={(v) => saveSettings.mutate(v)} saving={saveSettings.isPending} />
        </div>
      )}
      <ErrorBanner error={saveSettings.error} />

      {isOwner && (
        <section className={s.panel}>
          <div className={s.panelHead}><h2>People who use DukanSathi</h2><button type="button" className={s.small} onClick={() => setAdding(true)}>+ Add a person</button></div>
          {users.isLoading && <Loading compact />}
          {users.data?.items.map((u) => (
            <div key={u.id} className={s.dl}>
              <span className={cx(s.pill, u.role === 'owner' ? s.pBlue : s.pOrange)} style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 12 }}>{initials(u.name)}</span>
              <div className={s.dlName}><div>{u.name}</div><div>{u.role === 'owner' ? 'Owner · everything' : 'Helper · billing and stock only'} · {u.mobile}</div></div>
              {u.role !== 'owner' && <button type="button" className={s.small} disabled={remove.isPending} onClick={() => { if (window.confirm(`Remove ${u.name}'s login?`)) remove.mutate(u.id); }}>Remove</button>}
            </div>
          ))}
          <ErrorBanner error={remove.error} />
        </section>
      )}

      {isOwner && (
        <section className={s.panel}>
          <h2>Backup &amp; data</h2>
          <div className={s.dl}>
            <div className={s.dlName}><div>Your data</div><div>Saved in your MongoDB Atlas database as you work. Download a copy any time.</div></div>
            <button type="button" className={cx(s.b, s.bBlue)} disabled={exportAll.isPending} onClick={() => exportAll.mutate()}>{exportAll.isPending ? 'Preparing…' : 'Download all my data (Excel)'}</button>
          </div>
          <ErrorBanner error={exportAll.error} />
        </section>
      )}

      <section className={s.panel}>
        <h2>Your login</h2>
        <div className={s.dl}>
          <div className={s.dlName}><div>Password</div><div>Change it any time. Your other phones and computers are signed out when you do.</div></div>
          <button type="button" className={cx(s.b, s.bLine)} onClick={() => setChangingPw(true)}>Change password</button>
        </div>
      </section>

      {isOwner && <AIUsagePanel />}

      {editing && <EditDialog b={x} onClose={() => setEditing(false)} />}
      {changingPw && <ChangePasswordDialog shop={x.name} onClose={() => setChangingPw(false)} />}
      {adding && <AddPersonDialog onClose={() => setAdding(false)} />}
    </main>
  );
}

function syncBusiness(qc: ReturnType<typeof useQueryClient>, x: Business) {
  qc.setQueryData(['business'], x);
  const st = useAuthStore.getState();
  if (st.token && st.user) st.setSession({ token: st.token, expiresAt: '', user: st.user, business: x });
}

function fyRange(start: number) {
  const now = new Date();
  const y = now.getMonth() + 1 >= start ? now.getFullYear() : now.getFullYear() - 1;
  const end = new Date(y + 1, start - 1, 0);
  return `${MONTHS[start - 1]} ${y} – ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
}

function BillSettings({ b, onSave, saving }: { b: Business; onSave: (v: Partial<BusinessSettings>) => void; saving: boolean }) {
  const [prefix, setPrefix] = useState(b.settings.billPrefix);
  const [footer, setFooter] = useState(b.settings.billFooter);
  const [printer, setPrinter] = useState(b.settings.defaultPrinter ?? 'thermal_3in');
  const [negative, setNegative] = useState(Boolean(b.settings.allowNegativeStock));
  return (
    <section className={cx(s.panel, s.grow1)}>
      <h2>Bills</h2>
      <label className={form.field}>Bill number starts with<input className={form.input} maxLength={10} value={prefix} onChange={(e) => setPrefix(e.target.value)} /></label>
      <label className={form.field}>Message at the bottom of bills<input className={form.input} maxLength={200} value={footer} onChange={(e) => setFooter(e.target.value)} /></label>
      <label className={form.field}>Default printer
        <select className={form.input} value={printer} onChange={(e) => setPrinter(e.target.value as BusinessSettings['defaultPrinter'])}>
          {Object.entries(PRINTERS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className={s.dl}>
        <div className={s.dlName}><div>Allow billing when stock shows 0</div><div>Turn on if you sell before entering new stock</div></div>
        <input type="checkbox" style={{ width: 26, height: 26 }} checked={negative} onChange={(e) => setNegative(e.target.checked)} />
      </label>
      <button type="button" className={cx(s.b, s.bBlue)} disabled={saving} onClick={() => onSave({ billPrefix: prefix, billFooter: footer, defaultPrinter: printer, allowNegativeStock: negative })}>Save bill settings</button>
    </section>
  );
}

function EditDialog({ b, onClose }: { b: Business; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ name: b.name, type: b.type, mobile: b.mobile, line: b.address.line, city: b.address.city ?? '', state: b.address.state ?? '', pincode: b.address.pincode ?? '', gstin: b.gstin ?? '', fy: b.fyStartMonth });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }));
  const save = useMutation({
    mutationFn: () => erp.updateBusiness({
      name: v.name, type: v.type, mobile: v.mobile, address: { line: v.line, city: v.city, state: v.state, pincode: v.pincode },
      gstin: v.gstin.trim().toUpperCase(), gstRegistered: v.gstin.trim() !== '', fyStartMonth: Number(v.fy),
    }),
    onSuccess: (x) => { syncBusiness(qc, x); onClose(); },
  });
  return (
    <Modal title="Edit business details" onClose={onClose} width={620}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label className={form.field}>Shop name<input className={form.input} required value={v.name} onChange={set('name')} /></label>
        <div className={form.row}>
          <label className={form.field}>Business type<select className={form.input} value={v.type} onChange={set('type')}>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className={form.field}>Shop mobile<input className={form.input} required value={v.mobile} onChange={set('mobile')} /></label>
        </div>
        <label className={form.field}>Address<input className={form.input} value={v.line} onChange={set('line')} /></label>
        <div className={form.row}>
          <label className={form.field}>City<input className={form.input} value={v.city} onChange={set('city')} /></label>
          <label className={form.field}>PIN code<input className={form.input} inputMode="numeric" maxLength={6} value={v.pincode} onChange={set('pincode')} /></label>
        </div>
        <div className={form.row}>
          <label className={form.field}>State<input className={form.input} value={v.state} onChange={set('state')} /></label>
          <label className={form.field}>GSTIN (leave empty if not registered)<input className={form.input} maxLength={15} value={v.gstin} onChange={set('gstin')} /></label>
        </div>
        <label className={form.field}>Financial year starts in<select className={form.input} value={v.fy} onChange={set('fy')}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
        <ErrorBanner error={save.error} />
        <div className={form.actions}>
          <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={form.primary} disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  );
}

function AddPersonDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [pwCheck, setPwCheck] = useState<PasswordCheck | null>(null);
  const add = useMutation({ mutationFn: () => erp.addUser({ name, mobile, password }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); onClose(); } });
  return (
    <Modal title="Add a helper" onClose={onClose}>
      <p className={form.note}>Helpers can make bills and update stock. They can’t see money, accounts or reports.</p>
      <form onSubmit={async (e) => { e.preventDefault(); const c = await checkPassword(password, personalWords(mobile, name)); setPwCheck(c); if (c.ok) add.mutate(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label className={form.field}>Name<input className={form.input} required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className={form.field}>Mobile (they log in with this)<input className={form.input} required inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} /></label>
        <PasswordField label="Password for them" labelClassName={form.field} inputClassName={form.input} required autoComplete="new-password"
          meter personal={personalWords(mobile, name)} onCheck={setPwCheck} value={password} onChange={setPassword} />
        <ErrorBanner error={add.error} />
        <div className={form.actions}>
          <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
          <button type="submit" className={form.primary} disabled={add.isPending || (pwCheck != null && !pwCheck.ok)}>Add helper</button>
        </div>
      </form>
    </Modal>
  );
}


function ChangePasswordDialog({ shop, onClose }: { shop: string; onClose: () => void }) {
  const user = useAuthStore((st) => st.user);
  const setSession = useAuthStore((st) => st.setSession);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [check, setCheck] = useState<PasswordCheck | null>(null);
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: () => authService.changePassword(cur, next),
    onSuccess: (sess) => { setSession(sess); setDone(true); },
  });
  const mismatch = again.length > 0 && again !== next;
  return (
    <Modal title="Change password" onClose={onClose}>
      {done ? (
        <>
          <p className={form.note}>Your password is changed. Other phones and computers were signed out.</p>
          <div className={form.actions}><button type="button" className={form.primary} onClick={onClose}>Done</button></div>
        </>
      ) : (
        <form onSubmit={async (e) => { e.preventDefault(); if (mismatch) return; const c = await checkPassword(next, personalWords(user?.mobile, user?.name, shop)); setCheck(c); if (c.ok) save.mutate(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input type="text" autoComplete="username" value={user?.mobile ?? ''} readOnly hidden />
          <PasswordField label="Current password" labelClassName={form.field} inputClassName={form.input} required autoComplete="current-password" value={cur} onChange={setCur} />
          <PasswordField label="New password" labelClassName={form.field} inputClassName={form.input} required autoComplete="new-password" placeholder="At least 12 characters"
            meter personal={personalWords(user?.mobile, user?.name, shop)} onCheck={setCheck} value={next} onChange={setNext} />
          <PasswordField label="Type the new password again" labelClassName={form.field} inputClassName={form.input} required autoComplete="new-password" value={again} onChange={setAgain} />
          {mismatch && <p className={form.note} role="status" style={{ color: 'var(--red)' }}>The two new passwords don’t match yet.</p>}
          <ErrorBanner error={save.error} />
          <div className={form.actions}>
            <button type="button" className={form.secondary} onClick={onClose}>Cancel</button>
            <button type="submit" className={form.primary} disabled={save.isPending || (check != null && !check.ok) || mismatch || !cur || !next}>{save.isPending ? 'Saving…' : 'Change password'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

const KIND: Record<string, string> = { chat: 'Chat answers', summary: 'Chat summaries', embed: 'Document search (embeddings)', rerank: 'Document ranking', parse: 'Reading scanned pages', speech: 'Voice to text', health: 'Health checks' };
const n = (v: number) => v.toLocaleString('en-IN');

/** AI calls made for this shop in the last 30 days, from the server's usage log (no messages are stored there). */
function AIUsagePanel() {
  const u = useQuery({ queryKey: ['ai', 'usage', 30], queryFn: () => aiApi.usage(30), staleTime: 60_000 });
  return (
    <section className={s.panel}>
      <h2>AI usage · last 30 days</h2>
      {u.isLoading && <Loading compact />}
      {u.isError && <ErrorState compact error={u.error} onRetry={() => u.refetch()} />}
      {u.data && (
        <>
          <p className={s.usageSum}>
            {n(u.data.total.requests)} AI requests · {n(u.data.total.inputTokens)} tokens sent · {n(u.data.total.outputTokens)} tokens received
            {u.data.total.errors ? ` · ${n(u.data.total.errors)} failed` : ''}{u.data.total.rateLimited ? ` (${n(u.data.total.rateLimited)} busy/limit)` : ''}
          </p>
          {u.data.items.length > 0 ? (
            <div className={s.usageWrap}>
              <table className={s.usageTable}>
                <thead><tr><th>What</th><th>Requests</th><th>Tokens in / out</th><th>Avg time</th></tr></thead>
                <tbody>
                  {u.data.items.map((r) => (
                    <tr key={`${r.kind}-${r.model}`}>
                      <td><div>{KIND[r.kind] ?? r.kind}</div><small>{r.model}</small></td>
                      <td>{n(r.requests)}{r.errors ? <small> · {n(r.errors)} failed</small> : null}</td>
                      <td>{n(r.inputTokens)} / {n(r.outputTokens)}{r.cachedTokens ? <small> · {n(r.cachedTokens)} cached</small> : null}</td>
                      <td>{(r.avgLatencyMs / 1000).toFixed(1)} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className={s.usageNote}>No AI requests yet.</p>}
          <p className={s.usageNote}>{u.data.costNote}</p>
        </>
      )}
    </section>
  );
}
