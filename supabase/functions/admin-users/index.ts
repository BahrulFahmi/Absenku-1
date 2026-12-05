// Manajemen akun login oleh HR (butuh JWT pengguna yang login).
// Aksi:
//   create        { employeeId, roles, password? }  -> buat akun Supabase Auth + profil + PIN -> { pin }
//   reset_pin     { employeeId }                    -> PIN baru -> { pin }
//   set_password  { employeeId, password }          -> ganti kata sandi
// PIN dibuat di server dan dijamin unik (login cukup dengan PIN).
// Hak akses dicek ulang di sini memakai fungsi has_perm() dengan token pemanggil.
import { createClient } from 'npm:@supabase/supabase-js@2';

const URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const WEAK = ['123456', '654321', '012345', '123123'];
const pinOk = (p: string) => /^\d{6}$/.test(p) && !WEAK.includes(p) && !/^(\d)\1{5}$/.test(p);
const randomPassword = () => crypto.randomUUID() + crypto.randomUUID();
const randomPin = () => { let p; do { const a = new Uint32Array(1); crypto.getRandomValues(a); p = String(100000 + (a[0] % 900000)); } while (!pinOk(p)); return p; };
// deno-lint-ignore no-explicit-any
async function assignPin(admin: any, uid: string): Promise<string | null> {
  for (let i = 0; i < 25; i++) {
    const pin = randomPin();
    const { data, error } = await admin.rpc('set_pin', { uid, pin });
    if (error) return null;
    if (data === true) return pin;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);
  const auth = req.headers.get('Authorization') || '';
  const caller = createClient(URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: who } = await caller.auth.getUser();
  if (!who?.user) return json({ error: 'Sesi berakhir. Silakan login kembali.' }, 401);
  const can = async (p: string) => (await caller.rpc('has_perm', { p })).data === true;

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: 'Permintaan tidak valid.' }, 400); }
  const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
  if (!(await can('employee.manage'))) return json({ error: 'Akses ditolak: Anda tidak memiliki izin untuk tindakan ini.' }, 403);

  const empId = String(b.employeeId || '');
  const { data: emp } = await admin.from('employees').select('id, email, name, active').eq('id', empId).maybeSingle();
  if (!emp) return json({ error: 'Data karyawan tidak ditemukan.' }, 404);
  const { data: prof } = await admin.from('profiles').select('id, roles').eq('employee_id', empId).maybeSingle();

  if (b.action === 'create') {
    if (prof) return json({ error: 'Karyawan ini sudah memiliki akun.' }, 409);
    const password = String(b.password || '');
    if (password && password.length < 8) return json({ error: 'Kata sandi minimal 8 karakter.' }, 400);
    let roles = Array.isArray(b.roles) ? (b.roles as string[]).filter((r) => ['employee', 'approver', 'admin', 'payroll'].includes(r)) : [];
    if (!roles.includes('employee')) roles = ['employee', ...roles];
    if (roles.some((r) => r === 'admin' || r === 'payroll') && !(await can('settings.manage'))) {
      return json({ error: 'Hanya Super Admin yang dapat memberi role Admin atau Payroll.' }, 403);
    }
    const { data: cu, error: ce } = await admin.auth.admin.createUser({
      email: emp.email, password: password || randomPassword(), email_confirm: true, user_metadata: { name: emp.name },
    });
    if (ce || !cu.user) {
      const msg = /already|registered|exists/i.test(ce?.message || '') ? 'Email sudah dipakai akun lain.' : 'Gagal membuat akun login.';
      return json({ error: msg }, 400);
    }
    const { error: pe } = await admin.from('profiles').insert({ id: cu.user.id, username: emp.email, email: emp.email, roles, employee_id: emp.id });
    if (pe) { await admin.auth.admin.deleteUser(cu.user.id); return json({ error: 'Gagal menyimpan profil akun.' }, 500); }
    const pin = await assignPin(admin, cu.user.id);
    if (!pin) return json({ error: 'Akun dibuat, tetapi PIN gagal dibuat. Gunakan "Reset PIN".' }, 500);
    return json({ userId: cu.user.id, roles, pin });
  }

  if (!prof) return json({ error: 'Akun tidak ditemukan.' }, 404);

  if (b.action === 'reset_pin') {
    const pin = await assignPin(admin, prof.id);
    if (!pin) return json({ error: 'Gagal menyimpan PIN.' }, 500);
    return json({ ok: true, pin });
  }

  if (b.action === 'set_password') {
    const password = String(b.password || '');
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      return json({ error: 'Kata sandi minimal 8 karakter dan mengandung huruf serta angka.' }, 400);
    }
    const { error } = await admin.auth.admin.updateUserById(prof.id, { password });
    if (error) return json({ error: 'Gagal mengganti kata sandi.' }, 500);
    return json({ ok: true });
  }

  return json({ error: 'Aksi tidak dikenal.' }, 400);
});
