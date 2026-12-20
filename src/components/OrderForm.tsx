import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, UserPlus, Wallet } from 'lucide-react';
import {
  LIMITS,
  ROLE_LABEL,
  TRANSFER_STATUS_LIST,
  type CurrencyCode,
  type CustomerRecord,
  type StaffDirectoryEntry,
  type TransferStatus,
  type UserProfile,
} from '../types';
import {
  computeEquivalent,
  fmtIDR,
  fmtSAR,
  isValidNormalizedPhone,
  normalizePhone,
  todayStr,
} from '../lib/format';
import { createOrderWithAutoCustomer } from '../lib/services';
import { extractFriendlyError } from '../firebase';
import { useToast } from './ToastProvider';

interface OrderFormProps {
  actor: UserProfile;
  customers: CustomerRecord[];
  staffList: StaffDirectoryEntry[];
  defaultKurs: number;
  costKurs?: number | null;
  onCreated?: () => void;
  onOpenAddStaff?: (defaultRole: 'sales' | 'pengirim') => void;
}

export function OrderForm({
  actor,
  customers,
  staffList,
  defaultKurs,
  costKurs = null,
  onCreated,
  onOpenAddStaff,
}: OrderFormProps) {
  const { notify } = useToast();
  const [date, setDate] = useState(todayStr());
  const [customerName, setCustomerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [nominal, setNominal] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('SAR');
  const [kurs, setKurs] = useState(String(defaultKurs || 4865));
  const [kursEdited, setKursEdited] = useState(false);
  const [tujuan, setTujuan] = useState('');
  const [reservasi, setReservasi] = useState('');
  const [ongkir, setOngkir] = useState('');
  const [statusTransfer, setStatusTransfer] = useState<TransferStatus>('mix');
  const [keterangan, setKeterangan] = useState('');
  const [salesId, setSalesId] = useState('');
  const [senderId, setSenderId] = useState('');
  const [deductBalance, setDeductBalance] = useState(false);
  const [isTermDeposit, setIsTermDeposit] = useState(false);
  const [termDepositAmountIdr, setTermDepositAmountIdr] = useState('');
  const [termDepositDueDate, setTermDepositDueDate] = useState('');
  const [termDepositNote, setTermDepositNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!kursEdited && defaultKurs > 0) {
      setKurs(String(defaultKurs));
    }
  }, [defaultKurs, kursEdited]);

  const normalizedPhone = normalizePhone(buyerPhone);
  const matchedCustomer = useMemo(() => {
    if (!isValidNormalizedPhone(normalizedPhone)) return null;
    return customers.find((c) => c.id === normalizedPhone) || null;
  }, [customers, normalizedPhone]);

  const equivalent = useMemo(
    () => computeEquivalent(Number(nominal), currency, Number(kurs)),
    [nominal, currency, kurs]
  );

  const salesOptions = staffList.filter((s) => s.active && (s.role === 'sales' || s.role === 'admin'));
  const senderOptions = staffList.filter((s) => s.active && s.role === 'pengirim');

  const canDeduct =
    actor.role === 'admin' &&
    Boolean(matchedCustomer) &&
    equivalent.idr > 0 &&
    (matchedCustomer?.balanceIdr || 0) >= equivalent.idr;

  const resetForm = () => {
    setDate(todayStr());
    setCustomerName('');
    setBuyerPhone('');
    setBuyerEmail('');
    setNominal('');
    setTujuan('');
    setReservasi('');
    setOngkir('');
    setStatusTransfer('mix');
    setKeterangan('');
    setSalesId('');
    setSenderId('');
    setDeductBalance(false);
    setIsTermDeposit(false);
    setTermDepositAmountIdr('');
    setTermDepositDueDate('');
    setTermDepositNote('');
  };

  const handleSelectExisting = (c: CustomerRecord) => {
    setCustomerName(c.name);
    setBuyerPhone(c.phone);
    setBuyerEmail(c.email || '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await createOrderWithAutoCustomer(
        actor,
        {
          date,
          customerName,
          buyerPhone,
          buyerEmail: buyerEmail.trim() || undefined,
          nominal: Number(nominal),
          currency,
          kurs: Number(kurs),
          costKurs: typeof costKurs === 'number' && costKurs >= LIMITS.MIN_KURS ? costKurs : null,
          tujuan,
          reservasi,
          ongkir,
          statusTransfer,
          keterangan,
          salesId: actor.role === 'admin' ? salesId : actor.uid,
          senderId: actor.role === 'admin' || actor.role === 'sales' ? senderId || undefined : undefined,
          deductBalance: actor.role === 'admin' && deductBalance && canDeduct,
          isTermDeposit,
          termDepositAmountIdr: isTermDeposit ? Number(termDepositAmountIdr || 0) : 0,
          termDepositDueDate: isTermDeposit ? termDepositDueDate : null,
          termDepositNote: isTermDeposit ? termDepositNote : null,
          termDepositStatus: isTermDeposit ? 'active' : 'none',
        },
        staffList
      );
      const inviteNote = res.buyerInviteCreated ? ' & email login diaktifkan' : '';
      if (res.customerAutoCreated) {
        notify(
          `Pesanan ${res.orderId} dibuat & pembeli baru (${customerName.trim()}) otomatis terdaftar${inviteNote}!`,
          'success'
        );
      } else if (res.paidFromBalanceIdr > 0) {
        notify(
          `Pesanan ${res.orderId} dibuat & saldo terpotong ${fmtIDR(res.paidFromBalanceIdr)}${inviteNote}.`,
          'success'
        );
      } else {
        notify(`Pesanan ${res.orderId} berhasil disimpan${inviteNote}.`, 'success');
      }
      resetForm();
      onCreated?.();
    } catch (err) {
      notify(extractFriendlyError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {customers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Pilih cepat pembeli terdaftar:</span>
          {customers.slice(0, 6).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => handleSelectExisting(c)}
              className={`px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap ${
                matchedCustomer?.id === c.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* Live Auto-Registration Status Indicator */}
      {buyerPhone.trim().length > 0 && isValidNormalizedPhone(normalizedPhone) && (
        <div
          className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs ${
            matchedCustomer
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          {matchedCustomer ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-semibold">Pembeli sudah terdaftar: {matchedCustomer.name}</span>
                <span className="text-emerald-700 ml-1">
                  · Total {matchedCustomer.totalOrders} order
                  {actor.role === 'admin' ? ` · Saldo ${fmtIDR(matchedCustomer.balanceIdr)}` : ''}
                </span>
              </div>
            </>
          ) : (
            <>
              <UserPlus className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="font-semibold">Pembeli baru terdeteksi ({normalizedPhone})</span>
                <span className="text-blue-700 ml-1">
                  · Sistem akan otomatis mendaftarkan pembeli ini saat pesanan pertama disimpan.
                </span>
              </div>
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Field label="Tanggal">
          <input
            type="text"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            maxLength={40}
            required
            className={inputCls}
          />
        </Field>

        <Field label="Nama Customer (Pembeli) *">
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Contoh: Ahmad Ufuq"
            maxLength={LIMITS.NAME_MAX}
            required
            className={inputCls}
          />
        </Field>

        <Field label="No. WhatsApp Pembeli *">
          <input
            type="tel"
            inputMode="tel"
            value={buyerPhone}
            onChange={(e) => setBuyerPhone(e.target.value)}
            placeholder="08xxxxxxxxxx"
            maxLength={22}
            required
            className={`${inputCls} font-mono tabular-nums`}
          />
        </Field>

        <Field label="Email Google Pembeli (Opsional)">
          <input
            type="email"
            inputMode="email"
            value={buyerEmail}
            onChange={(e) => setBuyerEmail(e.target.value)}
            placeholder="pembeli@gmail.com (agar bisa login)"
            maxLength={200}
            className={inputCls}
          />
        </Field>

        <div className="space-y-1.5 min-w-0">
          <label htmlFor="order-nominal" className="block text-xs font-medium text-slate-600">
            Nominal &amp; Mata Uang *
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_5.75rem] gap-2">
            <input
              id="order-nominal"
              type="number"
              inputMode="decimal"
              min="0.01"
              max={LIMITS.MAX_AMOUNT_IDR}
              step="any"
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              placeholder="Contoh: 5000"
              required
              className={`${baseControlCls} w-full min-w-0 font-mono tabular-nums`}
            />
            <select
              aria-label="Mata Uang"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className={`${baseControlCls} w-full font-semibold`}
            >
              <option value="SAR">SAR</option>
              <option value="IDR">IDR</option>
            </select>
          </div>
        </div>

        <Field label="Kurs (IDR per 1 SAR) *">
          <input
            type="number"
            inputMode="numeric"
            min={LIMITS.MIN_KURS}
            max={LIMITS.MAX_KURS}
            step="1"
            value={kurs}
            onChange={(e) => {
              setKursEdited(true);
              setKurs(e.target.value);
            }}
            required
            className={`${inputCls} font-mono tabular-nums`}
          />
        </Field>

        <div className="space-y-1.5 min-w-0">
          <div className="text-xs font-medium text-slate-600">Estimasi Konversi</div>
          <div className="h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-sm font-mono tabular-nums min-w-0">
            <span className="text-slate-500 text-xs whitespace-nowrap">
              {currency === 'SAR' ? 'Setara IDR' : 'Setara SAR'}
            </span>
            <span className="font-semibold text-slate-900 whitespace-nowrap truncate">
              {equivalent.idr > 0 ? (currency === 'SAR' ? fmtIDR(equivalent.idr) : fmtSAR(equivalent.sar)) : '—'}
            </span>
          </div>
        </div>

        <Field label="Tujuan">
          <input
            type="text"
            value={tujuan}
            onChange={(e) => setTujuan(e.target.value)}
            placeholder="Kantor / Hotel / Alamat"
            maxLength={LIMITS.TUJUAN_MAX}
            className={inputCls}
          />
        </Field>

        <Field label="Reservasi">
          <input
            type="text"
            value={reservasi}
            onChange={(e) => setReservasi(e.target.value)}
            placeholder="Kode / nama reservasi"
            maxLength={LIMITS.RESERVASI_MAX}
            className={inputCls}
          />
        </Field>

        <Field label="Ongkir">
          <input
            type="text"
            value={ongkir}
            onChange={(e) => setOngkir(e.target.value)}
            placeholder="Gratis / Nominal"
            maxLength={LIMITS.ONGKIR_MAX}
            className={inputCls}
          />
        </Field>

        <Field label="Status Transfer">
          <select
            value={statusTransfer}
            onChange={(e) => setStatusTransfer(e.target.value as TransferStatus)}
            className={inputCls}
          >
            {TRANSFER_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {st.toUpperCase()}
              </option>
            ))}
          </select>
        </Field>

        {actor.role === 'admin' ? (
          <>
            <Field label="PIC / Agen Penanggung Jawab">
              <select value={salesId} onChange={(e) => setSalesId(e.target.value)} className={inputCls}>
                <option value="">Admin langsung ({actor.name})</option>
                {salesOptions.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.name} ({ROLE_LABEL[s.role]})
                  </option>
                ))}
              </select>
            </Field>
            <div className="space-y-1.5 min-w-0">
              <Field label="Pengirim / Kurir (Opsional)">
                <select value={senderId} onChange={(e) => setSenderId(e.target.value)} className={inputCls}>
                  <option value="">
                    {senderOptions.length === 0 ? 'Belum ada pengirim aktif' : 'Tugaskan nanti'}
                  </option>
                  {senderOptions.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              {senderOptions.length === 0 && onOpenAddStaff && (
                <button
                  type="button"
                  onClick={() => onOpenAddStaff('pengirim')}
                  className="text-[11px] font-medium text-emerald-700 hover:underline"
                >
                  + Tambah Pengirim sekarang
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <Field label="PIC / Agen Penanggung Jawab">
              <div className="h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center text-sm text-slate-700 font-medium">
                {actor.name}
              </div>
            </Field>
            <Field label="Pengirim / Kurir (Opsional)">
              <select value={senderId} onChange={(e) => setSenderId(e.target.value)} className={inputCls}>
                <option value="">
                  {senderOptions.length === 0 ? 'Belum ada pengirim aktif' : 'Pilih pengirim / nanti'}
                </option>
                {senderOptions.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}

        <div className="sm:col-span-2 lg:col-span-3">
          <Field label="Keterangan Tambahan">
            <input
              type="text"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="Catatan khusus pesanan..."
              maxLength={LIMITS.KETERANGAN_MAX}
              className={inputCls}
            />
          </Field>
        </div>
      </div>

      {/* Optional Deposit Berjangka Agreement */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isTermDeposit}
            onChange={(e) => setIsTermDeposit(e.target.checked)}
            className="w-4 h-4 mt-0.5 accent-blue-600 rounded"
          />
          <div>
            <div className="text-sm font-medium text-slate-900">Aktifkan Sistem Deposit Berjangka</div>
            <div className="text-xs text-slate-500">
              Catat kesepakatan DP / cicilan dan tanggal jatuh tempo bersama pembeli.
            </div>
          </div>
        </label>
        {isTermDeposit && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <Field label="DP / Deposit Awal (IDR)">
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max={LIMITS.MAX_AMOUNT_IDR}
                step="1"
                value={termDepositAmountIdr}
                onChange={(e) => setTermDepositAmountIdr(e.target.value)}
                placeholder="Contoh: 5000000"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Tanggal Jatuh Tempo">
              <input
                type="date"
                value={termDepositDueDate}
                onChange={(e) => setTermDepositDueDate(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Catatan Kesepakatan">
              <input
                type="text"
                value={termDepositNote}
                onChange={(e) => setTermDepositNote(e.target.value)}
                placeholder="Contoh: Pelunasan 2x sebelum berangkat"
                maxLength={300}
                className={inputCls}
              />
            </Field>
          </div>
        )}
      </div>

      {actor.role === 'admin' && matchedCustomer && (
        <label
          className={`flex items-center gap-3 p-3.5 rounded-lg border text-sm transition-colors ${
            canDeduct
              ? 'bg-slate-50 border-slate-200 cursor-pointer hover:border-slate-300'
              : 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
          }`}
        >
          <input
            type="checkbox"
            checked={deductBalance && canDeduct}
            disabled={!canDeduct}
            onChange={(e) => setDeductBalance(e.target.checked)}
            className="w-4 h-4 accent-emerald-600 rounded"
          />
          <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />
          <div className="flex-1 min-w-0">
            <span className="font-medium text-slate-900">Potong langsung dari saldo pembeli</span>
            <span className="block sm:inline sm:ml-2 mt-0.5 sm:mt-0 text-xs text-slate-500 font-mono tabular-nums">
              Saldo: {fmtIDR(matchedCustomer.balanceIdr)}
              {equivalent.idr > 0 && ` · Tagihan: ${fmtIDR(equivalent.idr)}`}
            </span>
          </div>
        </label>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-60"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitting ? 'Menyimpan...' : 'Simpan Pesanan'}
        </button>
        <button
          type="button"
          onClick={resetForm}
          disabled={submitting}
          className="px-4 py-2.5 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
        >
          Bersihkan
        </button>
      </div>
    </form>
  );
}

const baseControlCls =
  'h-10 px-3 rounded-lg bg-white border border-slate-300 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors';

const inputCls = `w-full ${baseControlCls}`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5 min-w-0">
      <span className="block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}
