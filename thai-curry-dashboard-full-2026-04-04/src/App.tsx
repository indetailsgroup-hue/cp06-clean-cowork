import { lazy, Suspense, useState } from 'react';
import { Card } from './components/Card';
import { TimerRing } from './components/TimerRing';
import { CP_DATABASE } from './data/cpDatabase';

type Tab = 'dashboard' | 'master_sauce';

const DashboardFeature = lazy(async () => {
  const module = await import('./features/dashboard');
  return { default: module.DashboardFeature };
});

const MasterSauceFeature = lazy(async () => {
  const module = await import('./features/master_sauce');
  return { default: module.MasterSauceFeature };
});

const tabs: Array<{ id: Tab; label: string; description: string }> = [
  { id: 'dashboard', label: 'แดชบอร์ด', description: 'ภาพรวม GP และสถานะ guardrail' },
  { id: 'master_sauce', label: 'ศูนย์กลางเครื่องแกง', description: 'ตรวจสูตร CP-01 ถึง CP-06' },
];

export function App() {
  const cpItems = Object.values(CP_DATABASE);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [selectedCpId, setSelectedCpId] = useState<string>(cpItems[0]?.id ?? 'CP-01');
  const activeTab = tabs.find((item) => item.id === tab) ?? tabs[0];

  function openDashboardPricing(cpId: string): void {
    setSelectedCpId(cpId);
    setTab('dashboard');
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,#eef6e8_0%,#f8f9f5_48%,#edf2e3_100%)] px-4 py-6 text-slate-800 md:px-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="overflow-hidden rounded-[2rem] border border-[#d8dfcf] bg-[linear-gradient(135deg,#ffffff_0%,#eef5e8_52%,#e4edd9_100%)] p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center rounded-full bg-[#2D5A27]/10 px-3 py-1 text-sm font-bold text-[#2D5A27]">
                โคตรไทย 2 · Master PDI ERP System
              </div>
              <div>
                <h1 className="text-3xl font-black tracking-tight text-[#23461f] md:text-4xl">
                  คุม GP ให้เกิน 62% ทุก SKU พร้อมดูสถานะเครื่องแกงแบบหน้างานครัว
                </h1>
                <p className="mt-2 max-w-3xl text-sm text-slate-600 md:text-base">
                  หน้าจอหลักนี้เน้นการตัดสินใจเร็วในครัว: ดู guardrail, ตรวจ CCP, และเปิดข้อมูลเครื่องแกง CP-01 ถึง CP-06 ได้ทันที
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/70 bg-white/80 px-4 py-3 backdrop-blur">
                <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Guardrail</div>
                <div className="mt-1 text-2xl font-black text-[#2D5A27]">GP ≥ 62%</div>
              </div>
              <div className="rounded-2xl border border-white/70 bg-white/80 px-4 py-3 backdrop-blur">
                <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Compliance</div>
                <div className="mt-1 text-2xl font-black text-slate-800">HACCP / GMP 420</div>
              </div>
              <div className="rounded-2xl border border-white/70 bg-white/80 px-4 py-3 backdrop-blur">
                <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Active Tab</div>
                <div className="mt-1 text-2xl font-black text-slate-800">{activeTab.label}</div>
              </div>
            </div>
          </div>
        </header>

        <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <div className="grid gap-2 md:grid-cols-2">
              {tabs.map((item) => {
                const isActive = item.id === tab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`rounded-[1.5rem] border px-4 py-4 text-left transition-colors ${
                      isActive
                        ? 'border-[#2D5A27] bg-[#2D5A27] text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-[#9fb497] hover:bg-[#f3f7ee]'
                    }`}
                  >
                    <div className="text-lg font-black">{item.label}</div>
                    <div className={`mt-1 text-sm ${isActive ? 'text-white/80' : 'text-slate-500'}`}>
                      {item.description}
                    </div>
                  </button>
                );
              })}
            </div>

            <section>
              <Suspense
                fallback={
                  <Card title="กำลังโหลดข้อมูล" subtitle="เตรียมหน้าจอสำหรับหน้างานครัว">
                    <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-500">
                      กำลังโหลดโมดูล {activeTab.label}...
                    </div>
                  </Card>
                }
              >
                {tab === 'dashboard' ? (
                  <DashboardFeature selectedCpId={selectedCpId} onSelectedCpChange={setSelectedCpId} />
                ) : (
                  <MasterSauceFeature
                    selectedCpId={selectedCpId}
                    onSelectedCpChange={setSelectedCpId}
                    onOpenPricingWorkbench={openDashboardPricing}
                  />
                )}
              </Suspense>
            </section>
          </div>

          <aside>
            <Card title="ตัวจับเวลา Assembly" subtitle="ตั้งเวลาได้สูงสุด 300 วินาทีตาม flow งานหน้าเตา">
              <div className="flex flex-col items-center gap-4">
                <TimerRing seconds={timerSeconds} />
                <div className="grid w-full grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTimerSeconds(300)}
                    disabled={timerSeconds === 300}
                    className="rounded-xl bg-[#2D5A27] px-3 py-2 font-bold text-white transition-colors hover:bg-[#23461f] disabled:cursor-not-allowed disabled:bg-[#b8c8b0]"
                  >
                    เต็ม 300s
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimerSeconds(0)}
                    disabled={timerSeconds === 0}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    รีเซ็ต
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimerSeconds((current) => Math.max(0, current - 10))}
                    disabled={timerSeconds === 0}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    ลด 10s
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimerSeconds((current) => Math.min(300, current + 10))}
                    disabled={timerSeconds === 300}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    เพิ่ม 10s
                  </button>
                </div>
              </div>
            </Card>
          </aside>
        </section>
      </div>
    </main>
  );
}

