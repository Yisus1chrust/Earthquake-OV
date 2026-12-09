import React from 'react';

interface SeismicBackdropProps {
  intensity: number; // 0..1 driven subtly by drive + active state
  active: boolean;
}

/**
 * Custom charcoal-black pedal surface artwork with subtle, controlled crimson
 * seismic swirls and magma fault streaks. Designed so all silk-screened text,
 * tick marks, and hardware controls stay razor-sharp and legible.
 */
export const SeismicBackdrop: React.FC<SeismicBackdropProps> = ({ intensity, active }) => {
  const glowOpacity = active ? 0.32 + intensity * 0.28 : 0.14;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[22px]" aria-hidden="true">
      {/* Base deep charcoal radial gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 75% at 50% 38%, #1a1b20 0%, #121317 52%, #0b0c0f 100%)',
        }}
      />

      {/* Fine powder-coat metallic texture */}
      <div className="chassis-grain absolute inset-0 opacity-75" />

      {/* Subtle crimson ember under-glow along fault corridors */}
      <svg
        viewBox="0 0 920 610"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full transition-opacity duration-300"
        style={{ opacity: glowOpacity }}
      >
        <defs>
          <radialGradient id="emberPoolLeft" cx="18%" cy="76%" r="32%">
            <stop offset="0%" stopColor="#dc2626" stopOpacity="0.42" />
            <stop offset="48%" stopColor="#7f1d1d" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="emberPoolRight" cx="84%" cy="24%" r="30%">
            <stop offset="0%" stopColor="#b91c1c" stopOpacity="0.38" />
            <stop offset="52%" stopColor="#7f1d1d" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="emberPoolCenter" cx="50%" cy="84%" r="26%">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#7f1d1d" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="veinRedA" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7f1d1d" stopOpacity="0" />
            <stop offset="30%" stopColor="#dc2626" stopOpacity="0.72" />
            <stop offset="65%" stopColor="#ef4444" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#7f1d1d" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="veinRedB" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#991b1b" stopOpacity="0" />
            <stop offset="40%" stopColor="#b91c1c" stopOpacity="0.6" />
            <stop offset="75%" stopColor="#f87171" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#450a0a" stopOpacity="0" />
          </linearGradient>
          <filter id="softEmberBlur" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="2.6" />
          </filter>
        </defs>

        {/* Soft magma ambient pools */}
        <rect width="920" height="610" fill="url(#emberPoolLeft)" />
        <rect width="920" height="610" fill="url(#emberPoolRight)" />
        <rect width="920" height="610" fill="url(#emberPoolCenter)" />

        {/* Subtle glowing seismic swirl halos (blurred underlayer) */}
        <g filter="url(#softEmberBlur)" fill="none" strokeLinecap="round">
          <path
            d="M -10 470 C 70 435, 115 510, 195 485 C 265 462, 290 520, 355 545"
            stroke="url(#veinRedA)"
            strokeWidth="5.5"
            opacity="0.55"
          />
          <path
            d="M 590 78 C 665 112, 710 68, 790 104 C 845 130, 882 108, 935 142"
            stroke="url(#veinRedB)"
            strokeWidth="5"
            opacity="0.5"
          />
          <path
            d="M 650 565 C 715 520, 775 552, 838 498 C 875 468, 902 485, 930 455"
            stroke="url(#veinRedA)"
            strokeWidth="4.5"
            opacity="0.48"
          />
          <path
            d="M 18 118 C 72 95, 118 136, 178 106 C 224 83, 258 108, 302 92"
            stroke="url(#veinRedB)"
            strokeWidth="3.8"
            opacity="0.42"
          />
        </g>

        {/* Crisp fine magma swirl & tectonic fissure filaments */}
        <g fill="none" strokeLinecap="round">
          {/* Lower-left seismic swirl streak */}
          <path
            d="M -8 468 C 64 438, 112 508, 192 484 C 258 464, 286 516, 352 544"
            stroke="url(#veinRedA)"
            strokeWidth="1.5"
            opacity="0.82"
          />
          <path
            d="M 32 522 C 92 496, 140 538, 212 512 C 250 498, 282 528, 316 560"
            stroke="url(#veinRedB)"
            strokeWidth="1.1"
            opacity="0.58"
          />
          <path
            d="M 118 486 C 148 466, 178 462, 214 446"
            stroke="url(#veinRedA)"
            strokeWidth="0.95"
            opacity="0.55"
          />

          {/* Upper-right ember swirl */}
          <path
            d="M 594 80 C 668 114, 712 70, 792 106 C 846 131, 884 110, 934 142"
            stroke="url(#veinRedB)"
            strokeWidth="1.4"
            opacity="0.78"
          />
          <path
            d="M 678 66 C 734 86, 772 56, 836 82 C 874 98, 898 86, 926 98"
            stroke="url(#veinRedA)"
            strokeWidth="1.0"
            opacity="0.5"
          />

          {/* Lower-right magma curl */}
          <path
            d="M 652 564 C 718 522, 776 550, 838 498 C 874 468, 900 484, 928 456"
            stroke="url(#veinRedA)"
            strokeWidth="1.45"
            opacity="0.76"
          />
          <path
            d="M 728 574 C 774 544, 818 560, 868 522 C 892 504, 910 512, 928 496"
            stroke="url(#veinRedB)"
            strokeWidth="0.95"
            opacity="0.52"
          />

          {/* Upper-left subtle tremor filament */}
          <path
            d="M 16 118 C 70 96, 118 136, 178 106 C 224 83, 258 108, 302 92"
            stroke="url(#veinRedB)"
            strokeWidth="1.2"
            opacity="0.62"
          />
          <path
            d="M 48 142 C 94 128, 134 152, 188 130"
            stroke="url(#veinRedA)"
            strokeWidth="0.85"
            opacity="0.45"
          />

          {/* Delicate central tremor fracture behind stomp zone */}
          <path
            d="M 380 568 C 412 552, 434 574, 462 556 C 492 538, 518 564, 554 546"
            stroke="url(#veinRedA)"
            strokeWidth="1.15"
            opacity="0.54"
          />
        </g>
      </svg>

      {/* Subtle top-edge chamfer specular highlight */}
      <div
        className="absolute inset-x-0 top-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 4%, rgba(255,255,255,0.14) 24%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0.14) 76%, transparent 96%)',
        }}
      />
      {/* Subtle bottom chassis shadow rim */}
      <div
        className="absolute inset-x-0 bottom-0 h-[2px]"
        style={{
          background: 'linear-gradient(90deg, transparent, rgba(0,0,0,0.9), transparent)',
        }}
      />
    </div>
  );
};
