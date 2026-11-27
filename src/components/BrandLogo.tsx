import React, {useId} from 'react';

interface BrandLogoProps {
  className?: string;
}

/**
 * Monochrome high-voltage technical emblem: architectural uppercase "E"
 * crossed through the center by a luminous white electric arc bolt.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({className = 'w-11 h-11'}) => {
  const glowId = useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      className={className}
      role="img"
      aria-label="Central Técnica: emblema elétrico"
    >
      <defs>
        <filter id={glowId} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width="128" height="128" rx="20" fill="#08080A" />
      <rect
        x="3"
        y="3"
        width="122"
        height="122"
        rx="17"
        stroke="#FFFFFF"
        strokeOpacity="0.32"
        strokeWidth="2.5"
      />
      {/* Corner drafting crosshairs */}
      <path
        d="M14 22V14H22M114 22V14H106M14 106V114H22M114 106V114H106"
        stroke="#FFFFFF"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      {/* Architectural uppercase E */}
      <path
        d="M27 24H96V41H46V55H84V72H46V87H98V104H27V24Z"
        fill="#D4D4D8"
        fillOpacity="0.9"
      />
      {/* High-voltage luminous white lightning bolt */}
      <path
        d="M79 13L42 65H66L49 115L97 58H72L79 13Z"
        fill="#FFFFFF"
        stroke="#050505"
        strokeWidth="4.5"
        strokeLinejoin="round"
        filter={`url(#${glowId})`}
      />
    </svg>
  );
};
