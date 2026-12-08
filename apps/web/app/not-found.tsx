import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F6F4] p-6">
      <div className="pf-panel w-full max-w-[480px] p-7">
        <div className="pf-eyebrow">404 / Not found</div>
        <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-[#111315]">
          That workspace page does not exist.
        </h1>
        <p className="mt-2 text-[13px] leading-[1.5] text-[#4A4F55]">
          The requested destination may have moved or may no longer be
          available.
        </p>
        <Link className="pf-btn pf-btn-primary mt-5 inline-flex" href="/dashboard">
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
