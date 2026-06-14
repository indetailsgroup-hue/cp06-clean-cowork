// src/features/enterprise-structure/components/KitchenNodeList.tsx
// Paginated table component for listing and managing Kitchen Node entities
// Validates: Requirements 5.1, 5.4, 5.7, 9.3

import { useState } from 'react';
import { useKitchenNodes, useDeactivateKitchenNode } from '../hooks/useKitchenNodes';
import { useLocations } from '../hooks/useLocations';
import { useTopologyCompleteness } from '../hooks/useTopologyKPIs';
import type { KitchenNode, KitchenNodeType } from '../types/enterprise';

const NODE_TYPE_LABELS: Record<KitchenNodeType, string> = {
  prep_station: 'Prep Station',
  cook_station: 'Cook Station',
  assembly_station: 'Assembly Station',
  wash_station: 'Wash Station',
  storage_zone: 'Storage Zone',
};

const NODE_TYPE_FILTER_OPTIONS: { value: KitchenNodeType; label: string }[] = [
  { value: 'prep_station', label: 'Prep Station' },
  { value: 'cook_station', label: 'Cook Station' },
  { value: 'assembly_station', label: 'Assembly Station' },
  { value: 'wash_station', label: 'Wash Station' },
  { value: 'storage_zone', label: 'Storage Zone' },
];

export function KitchenNodeList() {
  const [page, setPage] = useState(1);
  const [filterLocationId, setFilterLocationId] = useState<string>('');
  const [filterNodeType, setFilterNodeType] = useState<string>('');
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);

  const pageSize = 20;

  // Fetch kitchen nodes with filters (already sorted by sort_order, node_name in hook)
  const { data, isLoading, isError, error } = useKitchenNodes({
    page,
    page_size: pageSize,
    location_id: filterLocationId || undefined,
    node_type: (filterNodeType as KitchenNodeType) || undefined,
  });

  const deactivateMutation = useDeactivateKitchenNode();

  // Fetch kitchen-type locations for the filter dropdown
  const { data: centralKitchens } = useLocations({
    location_type: 'central_kitchen',
    is_active: true,
    page_size: 100,
  });

  const { data: branchKitchens } = useLocations({
    location_type: 'branch_kitchen',
    is_active: true,
    page_size: 100,
  });

  const kitchenLocations = [
    ...(centralKitchens?.data ?? []),
    ...(branchKitchens?.data ?? []),
  ].sort((a, b) => a.location_name.localeCompare(b.location_name));

  // Topology completeness for the selected location
  const { data: topologyData } = useTopologyCompleteness();
  const selectedTopology = filterLocationId
    ? topologyData?.find((t) => t.location_id === filterLocationId)
    : null;

  function showToast(message: string, tone: 'success' | 'error') {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  }

  async function handleDeactivate(node: KitchenNode) {
    if (!window.confirm(`ยืนยันการปิดใช้งาน Kitchen Node "${node.node_name}"?`)) {
      return;
    }

    try {
      await deactivateMutation.mutateAsync(node.id);
      showToast(`ปิดใช้งาน "${node.node_name}" สำเร็จ`, 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการปิดใช้งาน';
      showToast(message, 'error');
    }
  }

  function getCompletenessColor(pct: number): string {
    if (pct >= 100) return 'bg-green-50 text-green-700 border-green-200';
    if (pct >= 75) return 'bg-yellow-50 text-yellow-700 border-yellow-200';
    if (pct >= 50) return 'bg-orange-50 text-orange-700 border-orange-200';
    return 'bg-red-50 text-red-700 border-red-200';
  }

  const totalPages = data ? Math.ceil(data.total_count / pageSize) : 0;

  return (
    <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
      <h2 className="text-lg font-bold text-stone-800 mb-4">รายการ Kitchen Nodes</h2>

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

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        {/* Location Filter */}
        <div className="flex-1">
          <label htmlFor="filter-location" className="sr-only">
            กรองตามสถานที่
          </label>
          <select
            id="filter-location"
            value={filterLocationId}
            onChange={(e) => {
              setFilterLocationId(e.target.value);
              setPage(1);
            }}
            aria-label="กรองตามสถานที่"
            className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
          >
            <option value="">ทุกสถานที่</option>
            {kitchenLocations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.location_name} ({loc.location_type === 'central_kitchen' ? 'ครัวกลาง' : 'ครัวสาขา'})
              </option>
            ))}
          </select>
        </div>

        {/* Node Type Filter */}
        <div className="flex-1">
          <label htmlFor="filter-node-type" className="sr-only">
            กรองตามประเภท Node
          </label>
          <select
            id="filter-node-type"
            value={filterNodeType}
            onChange={(e) => {
              setFilterNodeType(e.target.value);
              setPage(1);
            }}
            aria-label="กรองตามประเภท Node"
            className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white"
          >
            <option value="">ทุกประเภท</option>
            {NODE_TYPE_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Topology Completeness Indicator */}
      {filterLocationId && selectedTopology && (
        <div className="mb-4 flex items-center gap-2" aria-label="ความสมบูรณ์ของ topology">
          <span className="text-sm text-stone-600">Topology Completeness:</span>
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${getCompletenessColor(selectedTopology.completeness_pct)}`}
            aria-label={`ความสมบูรณ์ ${selectedTopology.completeness_pct}%`}
          >
            {selectedTopology.completeness_pct}%
          </span>
          {selectedTopology.missing_node_types && selectedTopology.missing_node_types.length > 0 && (
            <span className="text-xs text-stone-500">
              (ขาด: {selectedTopology.missing_node_types.map((t) => NODE_TYPE_LABELS[t] ?? t).join(', ')})
            </span>
          )}
        </div>
      )}

      {filterLocationId && !selectedTopology && topologyData && (
        <div className="mb-4 flex items-center gap-2" aria-label="ความสมบูรณ์ของ topology">
          <span className="text-sm text-stone-500">ไม่มีข้อมูล topology สำหรับสถานที่นี้</span>
        </div>
      )}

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
              {filterLocationId || filterNodeType
                ? 'ไม่พบ Kitchen Node ที่ตรงกับตัวกรอง'
                : 'ยังไม่มีข้อมูล Kitchen Node'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" aria-label="ตารางรายการ Kitchen Nodes">
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="pb-3 pr-4 font-medium">ลำดับ</th>
                    <th className="pb-3 pr-4 font-medium">ชื่อ Node</th>
                    <th className="pb-3 pr-4 font-medium">ประเภท</th>
                    <th className="pb-3 pr-4 font-medium">กำลังการผลิต</th>
                    <th className="pb-3 pr-4 font-medium">สถานะ</th>
                    <th className="pb-3 font-medium">
                      <span className="sr-only">จัดการ</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((node) => (
                    <tr
                      key={node.id}
                      className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
                    >
                      <td className="py-3 pr-4 text-stone-500 font-mono text-xs">
                        {node.sort_order}
                      </td>
                      <td className="py-3 pr-4 text-stone-800 font-medium">
                        {node.node_name}
                      </td>
                      <td className="py-3 pr-4 text-stone-600">
                        {NODE_TYPE_LABELS[node.node_type] ?? node.node_type}
                      </td>
                      <td className="py-3 pr-4 text-stone-600 font-mono text-xs">
                        {node.capacity_units}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            node.is_active
                              ? 'bg-green-50 text-green-700 border border-green-200'
                              : 'bg-stone-100 text-stone-500 border border-stone-200'
                          }`}
                        >
                          {node.is_active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                        </span>
                      </td>
                      <td className="py-3">
                        {node.is_active && (
                          <button
                            type="button"
                            onClick={() => handleDeactivate(node)}
                            disabled={deactivateMutation.isPending}
                            aria-label={`ปิดใช้งาน Kitchen Node ${node.node_name}`}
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
