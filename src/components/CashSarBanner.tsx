import { MessageCircle, Plus, TrendingUp, Wallet } from 'lucide-react';
import type { GlobalSettings, UserRole } from '../types';
import { buildCashSarUpdateMessage, fmtDT, fmtIDR, fmtSAR, supportWaLink } from '../lib/format';

interface CashSarBannerProps {
  settings: GlobalSettings | null;
  role: UserRole;
  onManage?: () => void;
  compact?: boolean;
}

export function CashSarBanner({ settings, role, onManage, compact = false }: CashSarBannerProps) {
  const rawSar = Math.max(0, Number(settings?.cashSarBalance ?? 0));
  const rawIdr = Math.max(0, Number(settings?.cashIdrBalance ?? 0));
  const sellKurs = Number(settings?.defaultKurs ?? 4865);
  const costKurs = Number(settings?.costKurs ?? 0);
  const businessName = settings?.businessName || 'Hamra Exchange';
  const updatedLabel = settings?.cashSarUpdatedAt
    ? fmtDT(settings.cashSarUpdatedAt)
    : settings?.updatedAt
      ? fmtDT(settings.updatedAt)
      : 'Belum diperbarui';

  // Bidirectional conversion source of truth: derive available SAR from stored SAR or fallback from stored IDR
  const effectiveSar =
    rawSar > 0 ? rawSar : sellKurs > 0 && rawIdr > 0 ? rawIdr / sellKurs : 0;
  const saldoModalIdr = costKurs > 0 ? Math.round(effectiveSar * costKurs) : 0;
  const saldoJualIdr = Math.round(effectiveSar * (sellKurs > 0 ? sellKurs : 0));

  // ONLY Admin & Investor see Saldo Modal & Saldo Harga Jual
  const canSeeBalances = role === 'admin' || role === 'investor';
  const isRateOnlyRole = role === 'pembeli' || role === 'sales';

  const waHref =
    role === 'admin'
      ? `https://wa.me/?text=${encodeURIComponent(buildCashSarUpdateMessage(effectiveSar, sellKurs, updatedLabel, businessName))}`
      : isRateOnlyRole
        ? `https://wa.me/?text=${encodeURIComponent(
            [
              `KURS HARI INI — *${businessName.toUpperCase()}*`,
              `Rate aktif: *${fmtIDR(sellKurs)} / 1 SAR*`,
              `Diperbarui: ${updatedLabel}`,
              'Silakan balas pesan ini untuk pemesanan.',
            ].join('\n')
          )}`
        : supportWaLink(
            settings?.supportPhone,
            [
              `Halo Admin ${businessName},`,
              `Saya memantau update Saldo Modal (${costKurs > 0 ? fmtIDR(saldoModalIdr) : '-'}) & Saldo Harga Jual (${fmtIDR(saldoJualIdr)}) dari stok ${fmtSAR(effectiveSar)}.`,
            ].join('\n')
          );

  return (
    <section
      aria-label={canSeeBalances ? 'Saldo Modal dan Saldo Harga Jual' : 'Informasi Kurs Hari Ini'}
      className={`bg-white border border-emerald-200/90 border-l-4 border-l-emerald-600 rounded-2xl ${
        compact ? 'p-4' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div
          className={`grid grid-cols-1 ${
            canSeeBalances ? 'sm:grid-cols-2' : ''
          } gap-4 sm:gap-6 min-w-0 flex-1`}
        >
          {canSeeBalances ? (
            <>
              {/* Saldo Modal (at costKurs) */}
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">
                    Saldo Modal
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5 truncate">
                    {costKurs > 0 ? fmtIDR(saldoModalIdr) : 'Kurs Modal belum diatur'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {costKurs > 0 ? (
                      <>
                        Setara{' '}
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {fmtSAR(effectiveSar)}
                        </span>{' '}
                        · Kurs Modal{' '}
                        <span className="font-mono text-slate-700 tabular-nums">
                          {fmtIDR(costKurs)}/SAR
                        </span>
                      </>
                    ) : (
                      <span>
                        Stok{' '}
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {fmtSAR(effectiveSar)}
                        </span>{' '}
                        · Atur Kurs Modal di tombol Atur Saldo &amp; Kurs
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Saldo Harga Jual (at defaultKurs) */}
              <div className="flex items-start gap-3 min-w-0 sm:border-l sm:border-slate-100 sm:pl-5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                    Saldo Harga Jual
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5 truncate">
                    {fmtIDR(saldoJualIdr)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                    Setara{' '}
                    <span className="font-mono font-semibold text-slate-700 tabular-nums">
                      {fmtSAR(effectiveSar)}
                    </span>{' '}
                    · Kurs Jual{' '}
                    <span className="font-mono text-slate-700 tabular-nums">
                      {fmtIDR(sellKurs)}/SAR
                    </span>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Kurs Hari Ini ONLY for Buyer & PIC / Agen */
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 border border-slate-200/70 flex items-center justify-center shrink-0 mt-0.5">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Kurs Hari Ini (1 SAR)
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5 truncate">
                  {fmtIDR(sellKurs)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                  Update terakhir:{' '}
                  <span className="font-mono tabular-nums text-slate-700">{updatedLabel}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 xl:justify-end">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {role === 'admin' || role === 'sales' ? 'Bagikan Kurs WA' : 'Tanya / Pesan WA'}
          </a>
          {role === 'admin' && onManage && (
            <button
              type="button"
              onClick={onManage}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Atur Saldo &amp; Kurs
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
