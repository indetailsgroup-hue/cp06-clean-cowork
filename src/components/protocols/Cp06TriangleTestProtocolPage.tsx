import { useEffect } from 'react';
import {
  ArrowLeft,
  Beaker,
  ClipboardCheck,
  ShieldCheck,
  Thermometer,
  Users,
} from 'lucide-react';
import { Card } from '../ui/Card';
import { EXPERIMENTAL_SENSORY_PANEL_CP06_ID } from '../../data/navigation';

export const CP06_TRIANGLE_TEST_PROTOCOL_PATH = '/protocols/triangle-test-cp06-citrate-v1';

const RETURN_TO_CP06_HREF = `/?tab=${EXPERIMENTAL_SENSORY_PANEL_CP06_ID}`;

function normalizeProtocolPath(pathname: string): string {
  const trimmedPathname = pathname.trim();

  if (!trimmedPathname) {
    return '/';
  }

  return trimmedPathname.length > 1 ? trimmedPathname.replace(/\/+$/, '') : trimmedPathname;
}

export function isCp06TriangleTestProtocolPath(pathname: string): boolean {
  return normalizeProtocolPath(pathname) === CP06_TRIANGLE_TEST_PROTOCOL_PATH;
}

function SectionHeader({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: typeof Beaker;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-2xl bg-[#2D5A27] p-3 text-white shadow-sm">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <h2 className="font-[Sarabun] text-xl font-bold text-stone-900">{title}</h2>
        <p className="mt-1 text-sm text-stone-500">{subtitle}</p>
      </div>
    </div>
  );
}

export function Cp06TriangleTestProtocolPage() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Triangle Test Protocol — CP-06';

    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <div className="space-y-6" data-testid="cp06-triangle-protocol-page">
      <section className="rounded-[2rem] border border-emerald-200 bg-gradient-to-br from-[#F7FBF3] via-white to-[#EEF7EA] p-8 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="inline-flex rounded-full border border-emerald-200 bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">
              Protocol v1 · Pending Validation Gate
            </div>
            <h1 className="mt-4 font-[Sarabun] text-3xl font-black tracking-tight text-stone-900 sm:text-4xl">
              CP-06 Triangle Test Protocol
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
              ใช้สำหรับปลดล็อก CP06_CITRATE_OVERLAY อย่างเป็นระบบตามเกณฑ์ ISO 4120:2021
              โดยต้องได้ผล sensory ที่ไม่ชี้ว่าผู้บริโภครับรู้ความต่างเชิงลบจากสูตร baseline
              และต้องแนบหลักฐานครบก่อน human sign-off ทุกชั้น
            </p>
          </div>

          <a
            href={RETURN_TO_CP06_HREF}
            className="inline-flex items-center gap-2 self-start rounded-[1rem] border border-stone-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 shadow-sm transition-colors hover:bg-stone-50"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            กลับไปหน้า Sensory Panel
          </a>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-3">
          <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Panel Design</div>
            <div className="mt-2 text-sm font-semibold text-stone-800">Trained panel n ≥ 24</div>
            <div className="mt-1 text-sm text-stone-600">Soft water และ hard water เป็นคนละ session ห้าม merge ผล</div>
          </div>
          <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Stat Gate</div>
            <div className="mt-2 text-sm font-semibold text-stone-800">α = 0.05 · power = 0.80</div>
            <div className="mt-1 text-sm text-stone-600">ตีความ PASS เมื่อ arm เป้าหมายไม่เกิดความต่างเชิงรับรู้ที่ไม่ยอมรับได้</div>
          </div>
          <div className="rounded-[1.5rem] border border-stone-200 bg-white p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Activation Rule</div>
            <div className="mt-2 text-sm font-semibold text-stone-800">Flag stays OFF until sign-off</div>
            <div className="mt-1 text-sm text-stone-600">ต้องผ่าน checklist 11 ข้อและ 5 sign-offs ก่อนเปิดใช้สูตรจริง</div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <SectionHeader
            icon={Beaker}
            title="Test Setup"
            subtitle="dose arms, serving condition, และข้อห้ามระหว่างรัน"
          />

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 p-5">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Dose Arms</div>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-stone-700">
                <li>1. Control vs 0.15% citrate</li>
                <li>2. Control vs 0.30% citrate + salt offset</li>
                <li>3. Control vs 0.30% citrate without offset</li>
              </ul>
            </div>

            <div className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 p-5">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Serve Condition</div>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-stone-700">
                <li>เสิร์ฟที่ 60 ± 2 °C ทุก cup</li>
                <li>ใช้ 3-digit blind code และ balance odd-cup position</li>
                <li>แยก soft กับ hard water เป็นคนละ session ชัดเจน</li>
              </ul>
            </div>

            <div className="rounded-[1.5rem] border border-stone-100 bg-stone-50/60 p-5 md:col-span-2">
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Non-negotiables</div>
              <ul className="mt-3 grid gap-2 text-sm leading-relaxed text-stone-700 md:grid-cols-2">
                <li>ห้าม merge payload ของ soft และ hard session เข้าด้วยกัน</li>
                <li>ห้ามตัดสิน verdict จาก dry-run fixture examples</li>
                <li>ห้าม flip feature flag จากผลที่ยังไม่มี human approvals ครบ</li>
                <li>ห้าม persist example fixtures ลงตาราง sensory_panel_results</li>
              </ul>
            </div>
          </div>
        </Card>

        <Card>
          <SectionHeader
            icon={ClipboardCheck}
            title="Evidence Bundle"
            subtitle="สิ่งที่ต้องแนบก่อนขอ sign-off"
          />

          <ul className="mt-6 space-y-3 text-sm leading-relaxed text-stone-700">
            <li className="rounded-[1.25rem] border border-stone-100 bg-stone-50/60 p-4">
              Capture log ต่อ arm พร้อม serve-temp readings และ fatigue log
            </li>
            <li className="rounded-[1.25rem] border border-stone-100 bg-stone-50/60 p-4">
              JSON report แยกต่อ session พร้อม water hardness ชัดเจน
            </li>
            <li className="rounded-[1.25rem] border border-stone-100 bg-stone-50/60 p-4">
              Markdown summary และ exit criteria sheet ที่มี bilingual disclaimer ครบ
            </li>
            <li className="rounded-[1.25rem] border border-stone-100 bg-stone-50/60 p-4">
              Sign-off chain: R&amp;D lead, panel lead, QA, food safety, GM / owner
            </li>
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <SectionHeader
            icon={Users}
            title="Panel Requirements"
            subtitle="คุณสมบัติของ session ที่ถือว่าใช้ได้"
          />

          <ul className="mt-6 space-y-2 text-sm leading-relaxed text-stone-700">
            <li>ใช้ trained panel อย่างน้อย 24 คน</li>
            <li>บันทึก panel lead และ pseudo-ID panelists ครบ</li>
            <li>ระบุวันทดสอบ, water hardness, และ code set ทุกครั้ง</li>
            <li>กรณี hard-water replicate ต้องเก็บเป็น evidence แยกจาก soft baseline</li>
          </ul>
        </Card>

        <Card>
          <SectionHeader
            icon={Thermometer}
            title="Operational Guardrails"
            subtitle="ข้อกำกับตอนเตรียมและเสิร์ฟตัวอย่าง"
          />

          <ul className="mt-6 space-y-2 text-sm leading-relaxed text-stone-700">
            <li>pre-dissolve citrate ใน brine เย็นก่อนเติมเข้าระบบ</li>
            <li>รักษา CCP-04: จุดเติมต้อง ≤ 20 °C</li>
            <li>ถือ warming / handoff SLA ให้ทุกถ้วยอยู่ใน band เดียวกัน</li>
            <li>ถ้ามี out-of-band cup ต้องบันทึกเหตุผลใน capture log</li>
          </ul>
        </Card>

        <Card>
          <SectionHeader
            icon={ShieldCheck}
            title="Decision Gate"
            subtitle="เกณฑ์เปิดใช้ CP06_CITRATE_OVERLAY"
          />

          <ul className="mt-6 space-y-2 text-sm leading-relaxed text-stone-700">
            <li>Triangle arm เป้าหมายต้องผ่านเกณฑ์ p &gt; 0.05</li>
            <li>Hedonic Δ ต้องไม่เกิน 0.5 และ 95% CI ต้องไม่ชี้ผลลบ</li>
            <li>QDA ต้องไม่มี attribute ที่ทะลุ supra-threshold</li>
            <li>หากข้อใดตก ให้คง flag เป็น false และกลับไป reformulate / repeat panel</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}