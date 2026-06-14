// src/features/enterprise-structure/components/CompanyList.tsx
// Paginated table component for listing and managing Company entities
// Validates: Requirements 1.1, 1.4, 9.4

import { useState } from 'react';
import { useCompanies, useDeactivateCompany } from '../hooks/useCompanies';
import type { Company } from '../types/enterprise';

export function CompanyList() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const pageSize = 20;

  const { data, isLoading, isError, error } = useCompanies({
    page,
    page_size: pageSize,
    search: search || undefined,
  });

  const deactivateMutation = useDeactivateCompany();

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function handleDeactivate(company: Company) {
    if (!window.confirm(`ยืนยันการปิดใช้งานบริษัท "${company.company_name}"?`)) {
      return;
    }

    try {
      await deactivateMutation.mutateAsync(company.id);
      showToast(`ปิดใช้งานบริษัท "${company.company_name}" สำเร็จ`, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการปิดใช้งาน';
      showToast(message, 'error');
    }
  }

  const totalPages = data ? Math.ceil(data.total_count / pageSize) : 0;

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">รายการบริษัท</h2>

      {toast && (
        <div
          role="alert"
          aria-live="assertive"
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.tone === 'success'
              ? 'border-green-200 bg-green-50 text-green-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Search Input */}
      <div className="mb-4">
        <label htmlFor="company-search" className="sr-only">
          ค้นหาบริษัท
        </label>
        <input
          id="company-search"
          type="search"
          placeholder="ค้นหาชื่อบริษัท..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          aria-label="ค้นหาชื่อบริษัท"
          className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
        />
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="text-center py-8 text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล...
        </div>
      )}

      {/* Error State */}
      {isError && (
        <div className="text-center py-8 text-red-600" role="alert">
          เกิดข้อผิดพลาด: {error?.message ?? 'ไม่สามารถโหลดข้อมูลได้'}
        </div>
      )}

      {/* Table */}
      {data && !isLoading && (
        <>
          {data.data.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              {search ? 'ไม่พบบริษัทที่ตรงกับคำค้นหา' : 'ยังไม่มีข้อมูลบริษัท'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="ตารางรายการบริษัท">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">ชื่อบริษัท</th>
                    <th className="pb-3 pr-4 font-medium">Tax ID</th>
                    <th className="pb-3 pr-4 font-medium">อีเมลติดต่อ</th>
                    <th className="pb-3 pr-4 font-medium">สถานะ</th>
                    <th className="pb-3 font-medium">
                      <span className="sr-only">จัดการ</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((company) => (
                    <tr
                      key={company.id}
                      className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
                    >
                      <td className="py-3 pr-4 text-stone-800 font-medium">
                        {company.company_name}
                      </td>
                      <td className="py-3 pr-4 text-stone-600 font-mono text-xs">
                        {company.tax_id}
                      </td>
                      <td className="py-3 pr-4 text-stone-600">
                        {company.contact_email}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            company.is_active
                              ? 'bg-green-50 text-green-700 border border-green-200'
                              : 'bg-stone-100 text-stone-500 border border-stone-200'
                          }`}
                        >
                          {company.is_active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                        </span>
                      </td>
                      <td className="py-3">
                        {company.is_active && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(company)}
                            disabled={deactivateMutation.isPending}
                            aria-label={`ปิดใช้งานบริษัท ${company.company_name}`}
                            className="text-xs text-red-600 hover:text-red-800 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          >
                            ปิดใช้งาน
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <nav
              className="flex items-center justify-between mt-4 pt-4 border-t border-stone-100"
              aria-label="การแบ่งหน้า"
            >
              <p className="text-sm text-stone-500">
                แสดง {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, data.total_count)} จาก{' '}
                {data.total_count} รายการ
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  aria-label="หน้าก่อนหน้า"
                  className="px-3 py-1.5 text-sm border border-stone-200 rounded-lg hover:bg-stone-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  ก่อนหน้า
                </button>
                <span className="px-3 py-1.5 text-sm text-stone-600">
                  หน้า {page} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  aria-label="หน้าถัดไป"
                  className="px-3 py-1.5 text-sm border border-stone-200 rounded-lg hover:bg-stone-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  ถัดไป
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
