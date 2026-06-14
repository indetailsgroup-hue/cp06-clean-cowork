// src/features/enterprise-structure/components/TopologyDashboard.tsx
// Topology KPI Dashboard — displays enterprise structure metrics and incomplete location list
// Validates: Requirements 10.1, 10.2, 10.3, 10.5

import { useDashboardKPIs, useTopologyCompleteness } from '../hooks/useTopologyKPIs';
import type { KitchenNodeType, LocationType, TopologyCompleteness } from '../types/enterprise';

const LOCATION_TYPE_LABELS: Record<LocationType, string> = {
  central_kitchen: 'ครัวกลาง',
  branch_kitchen: 'ครัวสาขา',
  warehouse: 'คลังสินค้า',
  hub: 'ศูนย์กระจาย',
};

const NODE_TYPE_LABELS: Record<KitchenNodeType, string> = {
  prep_station: 'Prep Station',
  cook_station: 'Cook Station',
  assembly_station: 'Assembly Station',
  wash_station: 'Wash Station',
  storage_zone: 'Storage Zone',
};

function getCompletenessColor(pct: number): string {
  if (pct >= 100) return 'bg-green-50 text-green-700 border-green-200';
  if (pct >= 75) return 'bg-yellow-50 text-yellow-700 border-yellow-200';
  return 'bg-red-50 text-red-700 border-red-200';
}

function getCompletenessLabel(pct: number): string {
  if (pct >= 100) return 'สมบูรณ์';
  if (pct >= 75) return 'เกือบสมบูรณ์';
  return 'ไม่สมบูรณ์';
}

export function TopologyDashboard() {
  const {
    data: kpis,
    isLoading: kpisLoading,
    isError: kpisError,
    error: kpisErrorObj,
  } = useDashboardKPIs();

  const {
    data: completenessData,
    isLoading: completenessLoading,
    isError: completenessError,
    error: completenessErrorObj,
  } = useTopologyCompleteness();

  const isLoading = kpisLoading || completenessLoading;
  const isError = kpisError || completenessError;
  const errorMessage = kpisErrorObj?.message ?? completenessErrorObj?.message ?? 'ไม่สามารถโหลดข้อมูลได้';

  // Filter incomplete locations (completeness_pct < 100)
  const incompleteLocations: TopologyCompleteness[] = (completenessData ?? []).filter(
    (loc) => loc.completeness_pct < 100,
  );

  if (isLoading) {
    return (
      <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
        <div className="text-center py-8 text-stone-500" aria-live="polite">
          กำลังโหลดข้อมูล Dashboard...
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-white p-6 rounded-[2rem] border border-stone-100 shadow-sm">
        <div className="text-center py-8 text-red-600" role="alert">
          เกิดข้อผิดพลาด: {errorMessage}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Primary KPI Cards */}
      <section aria-label="ตัวชี้วัดหลัก Enterprise Topology">
        <h2 className="text-lg font-bold text-stone-800 mb-4">Enterprise Topology Dashboard</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Active Brands */}
          <div className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm">
            <p className="text-sm text-stone-500 mb-1">แบรนด์ที่ใช้งาน</p>
            <p className="text-2xl font-bold text-stone-800">
              {kpis?.active_brands_count ?? 0}
            </p>
          </div>

          {/* Active Locations by Type (4 cards) */}
          {(['central_kitchen', 'branch_kitchen', 'warehouse', 'hub'] as LocationType[]).map(
            (locType) => (
              <div
                key={locType}
                className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm"
              >
                <p className="text-sm text-stone-500 mb-1">
                  {LOCATION_TYPE_LABELS[locType]}
                </p>
                <p className="text-2xl font-bold text-stone-800">
                  {kpis?.active_locations_by_type[locType] ?? 0}
                </p>
              </div>
            ),
          )}

          {/* Active Kitchen Nodes */}
          <div className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm">
            <p className="text-sm text-stone-500 mb-1">Kitchen Nodes ที่ใช้งาน</p>
            <p className="text-2xl font-bold text-stone-800">
              {kpis?.active_kitchen_nodes_count ?? 0}
            </p>
          </div>

          {/* Overall Topology Completeness */}
          <div className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm">
            <p className="text-sm text-stone-500 mb-1">Topology Completeness</p>
            <div className="flex items-center gap-2">
              <p className="text-2xl font-bold text-stone-800">
                {kpis?.overall_topology_completeness_pct ?? 0}%
              </p>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium border ${getCompletenessColor(kpis?.overall_topology_completeness_pct ?? 0)}`}
                aria-label={`สถานะ: ${getCompletenessLabel(kpis?.overall_topology_completeness_pct ?? 0)}`}
              >
                {getCompletenessLabel(kpis?.overall_topology_completeness_pct ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section aria-label="สถิติ Brand-Location Assignment">
        <h3 className="text-base font-semibold text-stone-700 mb-3">สถิติ Assignment</h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Active Assignments */}
          <div className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm">
            <p className="text-sm text-stone-500 mb-1">Assignment ที่ใช้งาน</p>
            <p className="text-2xl font-bold text-stone-800">
              {kpis?.active_assignments_count ?? 0}
            </p>
          </div>

          {/* Avg Brands per Location */}
          <div className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm">
            <p className="text-sm text-stone-500 mb-1">เฉลี่ยแบรนด์/สาขา</p>
            <p className="text-2xl font-bold text-stone-800">
              {kpis?.avg_brands_per_location ?? 0}
            </p>
          </div>

          {/* Avg Locations per Brand */}
          <div className="bg-white p-5 rounded-[2rem] border border-stone-100 shadow-sm">
            <p className="text-sm text-stone-500 mb-1">เฉลี่ยสาขา/แบรนด์</p>
            <p className="text-2xl font-bold text-stone-800">
              {kpis?.avg_locations_per_brand ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Incomplete Locations List */}
      <section aria-label="รายการสถานที่ที่ topology ไม่สมบูรณ์">
        <h3 className="text-base font-semibold text-stone-700 mb-3">
          สถานที่ที่ Topology ไม่สมบูรณ์
          {incompleteLocations.length > 0 && (
            <span className="ml-2 text-sm font-normal text-stone-500">
              ({incompleteLocations.length} รายการ)
            </span>
          )}
        </h3>

        <div className="bg-white rounded-[2rem] border border-stone-100 shadow-sm overflow-hidden">
          {incompleteLocations.length === 0 ? (
            <div className="text-center py-8 text-stone-500">
              ทุกสถานที่ครัวมี topology สมบูรณ์ 100% 🎉
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table
                className="w-full text-sm"
                aria-label="ตารางสถานที่ที่ topology ไม่สมบูรณ์"
              >
                <thead>
                  <tr className="border-b border-stone-200 text-left text-stone-600">
                    <th className="px-6 py-3 font-medium">ชื่อสถานที่</th>
                    <th className="px-6 py-3 font-medium">Site Code</th>
                    <th className="px-6 py-3 font-medium">ประเภท</th>
                    <th className="px-6 py-3 font-medium">Completeness</th>
                    <th className="px-6 py-3 font-medium">Node Types ที่ขาด</th>
                  </tr>
                </thead>
                <tbody>
                  {incompleteLocations.map((loc) => (
                    <tr
                      key={loc.location_id}
                      className="border-b border-stone-100 hover:bg-stone-50 transition-colors"
                    >
                      <td className="px-6 py-3 text-stone-800 font-medium">
                        {loc.location_name}
                      </td>
                      <td className="px-6 py-3 text-stone-600 font-mono text-xs">
                        {loc.site_code}
                      </td>
                      <td className="px-6 py-3 text-stone-600">
                        {LOCATION_TYPE_LABELS[loc.location_type] ?? loc.location_type}
                      </td>
                      <td className="px-6 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border ${getCompletenessColor(loc.completeness_pct)}`}
                          aria-label={`ความสมบูรณ์ ${loc.completeness_pct}%`}
                        >
                          {loc.completeness_pct}%
                        </span>
                      </td>
                      <td className="px-6 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(loc.missing_node_types ?? []).map((nodeType) => (
                            <span
                              key={nodeType}
                              className="inline-flex items-center rounded-full px-2 py-0.5 text-xs bg-red-50 text-red-600 border border-red-200"
                            >
                              {NODE_TYPE_LABELS[nodeType] ?? nodeType}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
