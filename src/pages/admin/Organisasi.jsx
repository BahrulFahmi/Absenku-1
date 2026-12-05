import * as api from '../../lib/api.js';
import { posName } from '../../lib/domain.js';
import { Badge, FormError, useStore, useSubmit, useUI } from '../../components/ui.jsx';
import TrashBtn from '../../components/TrashBtn.jsx';

function RenameForm({ kind, item }) {
  const { close, toast } = useUI();
  const { onSubmit, error } = useSubmit((d) => { api.saveOrg(kind, item.id, d.name); close(); toast('Nama diperbarui.'); });
  return (
    <form onSubmit={onSubmit} noValidate>
      <label className="field"><span>Nama</span><input name="name" defaultValue={item.name} /></label>
      <FormError msg={error} />
      <div className="form-actions"><button type="button" className="btn" onClick={close}>Batal</button><button className="btn btn-primary">Simpan</button></div>
    </form>
  );
}

function OrgCard({ kind, title, list, countKey }) {
  const db = useStore();
  const { open, toast } = useUI();
  const add = useSubmit((d, fd, form) => { api.saveOrg(kind, null, d.name); form.reset(); toast(`${title} ditambahkan.`); });
  return (
    <section className="card">
      <div className="card-head"><h2>{title}</h2></div>
      <form onSubmit={add.onSubmit} noValidate className="row gap" style={{ marginBottom: 12, flexWrap: 'nowrap' }}>
        <input name="name" placeholder={`Nama ${title.toLowerCase()} baru`} aria-label={`Nama ${title.toLowerCase()} baru`} />
        <button className="btn btn-primary">Tambah</button>
      </form>
      <FormError msg={add.error} />
      <div className="table-wrap">
        <table className="t">
          <thead><tr><th>Nama</th><th className="num">Karyawan</th><th>Status</th><th /></tr></thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id}>
                <td>{x.name}</td>
                <td className="num">{db.employees.filter((e) => e.active && e[countKey] === x.id).length}</td>
                <td><Badge s={x.active ? 'Aktif' : 'Nonaktif'} /></td>
                <td><div className="acts">
                  <button className="btn btn-sm" onClick={() => open(`Ubah ${title.toLowerCase()}`, <RenameForm kind={kind} item={x} />)}>Ubah</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => { try { api.toggleOrg(kind, x.id); } catch (err) { toast(err.message, 'bad'); } }}>{x.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
                  <TrashBtn kind={kind === 'dept' ? 'departments' : 'positions'} id={x.id} label={x.name} />
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Organisasi() {
  const db = useStore();
  const kids = (id) => db.employees.filter((e) => e.active && e.supervisorId === id);
  const Node = ({ e }) => (
    <li>
      <strong>{e.name}</strong> <span className="muted small">· {posName(e.posId)}</span>
      {kids(e.id).length > 0 && <ul>{kids(e.id).map((k) => <Node key={k.id} e={k} />)}</ul>}
    </li>
  );
  const roots = db.employees.filter((e) => e.active && (!e.supervisorId || !db.employees.find((x) => x.id === e.supervisorId && x.active)));
  return (
    <>
      <div className="cols">
        <OrgCard kind="dept" title="Departemen" list={db.departments} countKey="deptId" />
        <OrgCard kind="pos" title="Jabatan" list={db.positions} countKey="posId" />
      </div>
      <section className="card">
        <div className="card-head"><h2>Struktur atasan &amp; bawahan</h2><span className="muted small">Atur atasan langsung di menu Karyawan</span></div>
        <div className="tree"><ul>{roots.map((e) => <Node key={e.id} e={e} />)}</ul></div>
      </section>
    </>
  );
}
