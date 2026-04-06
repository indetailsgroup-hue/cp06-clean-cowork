type SupplierSyncNoticeProps = {
  activeTab: string;
  status: {
    type: 'idle' | 'success' | 'error';
    message: string;
  };
};

export function SupplierSyncNotice({ activeTab, status }: SupplierSyncNoticeProps) {
  if (activeTab !== 'ingredients' || status.type === 'idle') return null;

  return (
    <div className={`mb-5 rounded-xl border px-4 py-3 text-sm font-bold ${
      status.type === 'success'
        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
        : 'bg-red-50 border-red-200 text-red-600'
    }`}>
      {status.message}
    </div>
  );
}