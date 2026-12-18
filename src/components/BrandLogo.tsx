export const HAMRA_LOGO_SRC = '/assets/aistudio/image_9ebddc97_4835f848.jpg';

interface BrandLogoProps {
  variant?: 'hero' | 'header' | 'sidebar';
  className?: string;
}

export function BrandLogo({ variant = 'header', className = '' }: BrandLogoProps) {
  if (variant === 'hero') {
    return (
      <img
        src={HAMRA_LOGO_SRC}
        alt="Hamra Exchange"
        referrerPolicy="no-referrer"
        className={`w-44 sm:w-48 h-auto object-contain select-none ${className}`}
      />
    );
  }

  if (variant === 'sidebar') {
    return (
      <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
        <div className="w-10 h-10 rounded-lg bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
          <img
            src={HAMRA_LOGO_SRC}
            alt="Hamra Exchange"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-white leading-tight truncate">Hamra Exchange</div>
          <div className="text-[11px] text-amber-300/90 leading-tight truncate">IDR / SAR</div>
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
        <img
          src={HAMRA_LOGO_SRC}
          alt="Hamra Exchange"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
        />
      </div>
      <span className="font-bold text-slate-900 tracking-tight">Hamra Exchange</span>
    </div>
  );
}
