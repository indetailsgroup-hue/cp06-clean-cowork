// src/features/enterprise-structure/components/BrandList.tsx
// Paginated brand list with filters and deactivate action
// Validates: Requirements 2.5, 9.1

import { useState, useCallback } from 'react';
import { useBrands, useDeactivateBrand } from '../hooks/useBrands';
import { useCompanies } from '../hooks/useCompanies';
import type { Brand } from '../types/enterprise';

export interface BrandListProps {
  /** Optional initial filter for company_id */
  initialCompanyId?: string;
}

export function BrandList({ initialCompanyId }: BrandListProps) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState(initialCompanyId ?? '');
  const [activeFilter, setActiveFilter] = useState<boolean | undefined>(undefined);

  const pageSize = 20;

  const { data: brandsData, isLoading, isError, error } = useBrands({
    page,
    page_size: pageSize,
    company_id: companyFilter || undefined,
    is_active: activeFilter,
    search: search || undefined,
  });

  const { data: companiesData } = useCompanies(
    { is_active: true, page_size: 100 }
  );

  const deactivateBrand = useDeactivateBrand();

  const brands = brandsData?.data ?? [];
  const totalCount = brandsData?.total_count ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);
  const companies = companiesData?.data ?? [];

  // Build a company name lookup for display
  const companyNameMap = new Map(
    companies.map((c) => [c.id, c.company_name])
  );

  const handleDeactivate = useCallback(
    async (brand: Brand) => {
      if (!window.confirm(`ยืนยันปิดการใช้งานแบรนด์ "${brand.brand_name}"?`)) {
        return;
      }
      try {
        await deactivateBrand.mutateAsync(brand.id);
      } catch {
        // Error handled via deactivateBrand.error
      }
    },
    [deactivateBrand]
  );

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearch(e.target.value);
      setPage(1);
    },
    []
  );

  const handleCompanyFilterChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      setCompanyFilter(e.target.value);
      setPage(1);
    },
    []
  );

  const handleActiveFilterChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const val = e.target.value;
      setActiveFilter(val === '' ? undefined : val === 'true');
      setPage(1);
    },
    []
  );

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div
        className="flex flex-wrap gap-3 items-end"
        role="search"
        aria-label="ค้นหาและกรองแบรนด์"
      >
        {/* Text Search */}
        <div className="flex flex-col gap-1">
          <label htmlFor="brand-search" className="text-xs font-medium text-stone-600">
            ค้นหา
          </label>
          <input
            id="brand-search"
            type="search"
            value={search}
            onChange={handleSearchChange}
            placeholder="ชื่อหรือรหัสแบรนด์..."
            className="border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white w-56"
          />
        </div>

        {/* Company Filter */}
        <div className="flex flex-col gap-1">
          <label htmlFor="brand-company-filter" className="text-xs font-medium text-stone-600">
            บริษัท
          </label>
          <select
            id="brand-company-filter"
            value={companyFilter}
            onChange={handleCompanyFilterChange}
            className="border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 appearance-none cursor-pointer w-48"
          >
            <option value="">ทั้งหมด</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.company_name}
              </option>
            ))}
          </select>
        </div>

        {/* Active Status Filter */}
        <div className="flex flex-col gap-1">
          <label htmlFor="brand-active-filter" className="text-xs font-medium text-stone-600">
            สถานะ
          </label>
          <select
            id="brand-active-filter"
            value={activeFilter === undefined ? '' : String(activeFilter)}
            onChange={handleActiveFilterChange}
            className="border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 appearance-none cursor-pointer w-36"
          >
            <option value="">ทั้งหมด</option>
            <option value="true">ใช้งาน</option>
            <option value="false">ปิดการใช้งาน</option>
          </select>
        </div>
      </div>

      {/* Mutation Error */}
      {deactivateBrand.isError && (
        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl p-3" role="alert">
          {deactivateBrand.error.message}
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-stone-200">
        <table className="w-full text-sm" aria-label="รายการแบรนด์">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th scope="col" className="text-left px-4 py-3 font-medium text-stone-600">
                ชื่อแบรนด์
              </th>
              <th scope="col" className="text-left px-4 py-3 font-medium text-stone-600">
                รหัส
              </th>
              <th scope="col" className="text-left px-4 py-3 font-medium text-stone-600">
                บริษัท
              </th>
              <th scope="col" className="text-center px-4 py-3 font-medium text-stone-600">
                สถานะ
              </th>
              <th scope="col" className="text-center px-4 py-3 font-medium text-stone-600">
                การดำเนินการ
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={5} className="text-center px-4 py-8 text-stone-400">
                  กำลังโหลด...
                </td>
              </tr>
            )}
            {isError && (
              <tr>
                <td colSpan={5} className="text-center px-4 py-8 text-red-500">
                  เกิดข้อผิดพลาด: {error?.message}
                </td>
              </tr>
            )}
            {!isLoading && !isError && brands.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center px-4 py-8 text-stone-400">
                  ไม่พบข้อมูลแบรนด์
                </td>
              </tr>
            )}
            {brands.map((brand) => (
              <tr
                key={brand.id}
                className="border-b border-stone-100 hover:bg-stone-50/50 transition-colors"
              >
                <td className="px-4 py-3 text-stone-800 font-medium">
                  {brand.brand_name}
                </td>
                <td className="px-4 py-3 text-stone-600 font-mono text-xs">
                  {brand.brand_code}
                </td>
                <td className="px-4 py-3 text-stone-600">
                  {companyNameMap.get(brand.company_id) ?? brand.company_id}
                </td>
                <td className="px-4 py-3 text-center">
                  {brand.is_active ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                      ใช้งาน
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-500">
                      ปิดการใช้งาน
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">
                  {brand.is_active && (
                    <button
                      type="button"
                      onClick={() => handleDeactivate(brand)}
                      disabled={deactivateBrand.isPending}
                      aria-label={`ปิดการใช้งานแบรนด์ ${brand.brand_name}`}
                      className="px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      ปิดการใช้งาน
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <nav
          className="flex items-center justify-between pt-2"
          aria-label="การนำทางหน้า"
        >
          <span className="text-xs text-stone-500">
            แสดง {brands.length} จาก {totalCount} รายการ
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              aria-label="หน้าก่อนหน้า"
              className="px-3 py-1.5 text-xs font-medium text-stone-600 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              ← ก่อนหน้า
            </button>
            <span className="px-3 py-1.5 text-xs text-stone-600">
              หน้า {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              aria-label="หน้าถัดไป"
              className="px-3 py-1.5 text-xs font-medium text-stone-600 bg-stone-100 border border-stone-200 rounded-lg hover:bg-stone-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              ถัดไป →
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
