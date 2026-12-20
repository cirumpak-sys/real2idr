import { Banknote, MessageCircle, Plus, TrendingUp } from 'lucide-react';
import type { GlobalSettings, UserRole } from '../types';
import { buildCashSarUpdateMessage, fmtDT, fmtIDR, fmtSAR, supportWaLink } from '../lib/format';

interface CashSarBannerProps {
  settings: GlobalSettings | null;
  role: UserRole;
  onManage?: () => void;
  compact?: boolean;
}

export function CashSarBanner({ settings, role, onManage, compact = false }: CashSarBannerProps) {
  const balanceSar = Math.max(0, Number(settings?.cashSarBalance ?? 0));
  const kurs = Number(settings?.defaultKurs ?? 4865);
  const businessName = settings?.businessName || 'Hamra Exchange';
  const updatedLabel = settings?.cashSarUpdatedAt ? fmtDT(settings.cashSarUpdatedAt) : 'Belum diperbarui';
  const idrEquivalent = Math.round(balanceSar * (kurs > 0 ? kurs : 0));

  const isBuyer = role === 'pembeli';
  const isStaff = role === 'admin' || role === 'sales';
  const waHref = isStaff
    ? `https://wa.me/?text=${encodeURIComponent(buildCashSarUpdateMessage(balanceSar, kurs, updatedLabel, businessName))}`
    : supportWaLink(
        settings?.supportPhone,
        isBuyer
          ? [
              `Halo Admin / PIC / Agen ${businessName},`,
              `Saya melihat rate aktif: *${fmtIDR(kurs)} / 1 SAR*.`,
              'Mohon info ketersediaan & cara pemesanan. Terima kasih.',
            ].join('\n')
          : [
              `Halo Admin / PIC / Agen ${businessName},`,
              `Saya melihat update Cash SAR tersedia: *${fmtSAR(balanceSar)}* dengan rate *${fmtIDR(kurs)} / 1 SAR*.`,
              'Mohon info ketersediaan & cara pemesanan. Terima kasih.',
            ].join('\n')
      );

  return (
    <section
      aria-label={isBuyer ? 'Informasi Rate Aktif' : 'Informasi Saldo Cash SAR Tersedia dan Rate Aktif'}
      className={`bg-white border border-emerald-200/90 border-l-4 border-l-emerald-600 rounded-2xl ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div
          className={`grid grid-cols-1 ${isBuyer ? '' : 'sm:grid-cols-2'} gap-4 sm:gap-8 min-w-0 flex-1`}
        >
          {/* Cash SAR Stock (hidden on BuyerView per user request) */}
          {!isBuyer && (
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                <Banknote className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                  Saldo Cash SAR Tersedia
                </div>
                <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5 truncate">
                  {fmtSAR(balanceSar)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {balanceSar > 0 ? (
                    <>
                      Setara ≈ <span className="font-mono font-medium text-slate-700 tabular-nums">{fmtIDR(idrEquivalent)}</span>
                    </>
                  ) : (
                    <span>Belum ada stok cash SAR tercatat</span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Active Rate */}
          <div className={`flex items-start gap-3 min-w-0 ${isBuyer ? '' : 'sm:border-l sm:border-slate-100 sm:pl-6'}`}>
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 border border-slate-200/70 flex items-center justify-center shrink-0 mt-0.5">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Rate / Kurs Aktif (1 SAR)
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5 truncate">
                {fmtIDR(kurs)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Update terakhir:{' '}
                <span className="font-mono tabular-nums text-slate-700">{updatedLabel}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 lg:justify-end">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {isStaff ? 'Bagikan WA' : 'Tanya / Pesan WA'}
          </a>
          {role === 'admin' && onManage && (
            <button
              type="button"
              onClick={onManage}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah SAR &amp; Rate
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
