import React from 'react';

export const OFFICIAL_BD_GOV_SEAL_URL =
  '/assets/aistudio/Government_Seal_of_Bangladesh.svg_7a2b4488.webp';

interface BangladeshEmblemProps {
  className?: string;
  size?: number;
  watermark?: boolean;
}

export const BangladeshEmblem: React.FC<BangladeshEmblemProps> = ({
  className = '',
  size = 84,
  watermark = false,
}) => {
  return (
    <div
      className={`inline-flex items-center justify-center select-none shrink-0 ${
        watermark ? 'pointer-events-none' : ''
      } ${className}`}
      style={{ width: size, height: size }}
      title="গণপ্রজাতন্ত্রী বাংলাদেশ সরকার"
    >
      <img
        src={OFFICIAL_BD_GOV_SEAL_URL}
        alt="গণপ্রজাতন্ত্রী বাংলাদেশ সরকার"
        width={size}
        height={size}
        className="w-full h-full object-contain rounded-full"
        draggable={false}
      />
    </div>
  );
};
