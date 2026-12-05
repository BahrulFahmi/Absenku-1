import * as api from '../lib/api.js';
import { isSuper } from '../lib/rbac.js';
import { useUI } from './ui.jsx';

/** Tombol "Hapus" (khusus Super Admin): memindahkan data ke Tempat Sampah, bukan menghapus langsung. */
export default function TrashBtn({ kind, id, label, after, className = 'btn btn-sm btn-danger-ghost' }) {
  const { confirm, toast } = useUI();
  if (!isSuper()) return null;
  return (
    <button type="button" className={className} onClick={() => confirm(
      'Pindahkan ke Tempat Sampah?',
      <p>{api.TRASH_KIND[kind]} <strong>{label}</strong> akan dipindah ke Tempat Sampah dan tidak terlihat oleh pengguna lain. Anda dapat memulihkannya kapan saja.</p>,
      'Hapus',
      () => api.trashItem(kind, id).then(() => { toast('Dipindah ke Tempat Sampah.'); after?.(); }),
      true,
    )}>Hapus</button>
  );
}
