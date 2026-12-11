import React from 'react';

export interface ScrollWheelSlotDef {
  id: 'strike' | 'heal' | 'shield' | 'lightning' | 'curse';
  label: string;
  modeTitle: string;
  color: string;
  secondary: string;
  glow: string;
}

export const SCROLL_WHEEL_SLOTS: ScrollWheelSlotDef[] = [
  {
    id: 'strike',
    label: 'Strike',
    modeTitle: 'STRIKE MODE',
    color: '#d97706',
    secondary: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.92)',
  },
  {
    id: 'heal',
    label: 'Heal',
    modeTitle: 'HEALING MODE',
    color: '#be123c',
    secondary: '#fb7185',
    glow: 'rgba(244, 63, 94, 0.9)',
  },
  {
    id: 'shield',
    label: 'Shield',
    modeTitle: 'SHIELD MODE',
    color: '#1d4ed8',
    secondary: '#60a5fa',
    glow: 'rgba(96, 165, 250, 0.9)',
  },
  {
    id: 'lightning',
    label: 'Lightning',
    modeTitle: 'CHAIN LIGHTNING',
    color: '#0284c7',
    secondary: '#7dd3fc',
    glow: 'rgba(56, 189, 248, 0.92)',
  },
  {
    id: 'curse',
    label: 'Curse',
    modeTitle: 'CURSE MODE',
    color: '#9333ea',
    secondary: '#d8b4fe',
    glow: 'rgba(192, 132, 252, 0.96)',
  },
];

export function getScrollWheelModeTitle(index: number): string {
  const safeIdx = ((index % SCROLL_WHEEL_SLOTS.length) + SCROLL_WHEEL_SLOTS.length) % SCROLL_WHEEL_SLOTS.length;
  return SCROLL_WHEEL_SLOTS[safeIdx].modeTitle;
}

const HEX_CLIP = 'polygon(50% 2%, 94% 25%, 94% 75%, 50% 98%, 6% 75%, 6% 25%)';

// Horizontal curve offsets forming the C-arc alongside the card edge (top/bottom closer, middle curved out)
const ARC_X_OFFSETS = [0, 14, 21, 14, 0];

function WheelHexGlyph({
  id,
  active,
  color,
  secondary,
}: {
  id: ScrollWheelSlotDef['id'];
  active: boolean;
  color: string;
  secondary: string;
}) {
  const strokeCol = active ? '#fff7ed' : secondary;
  const fillCol = active ? secondary : color;

  switch (id) {
    case 'strike':
      return (
        <svg viewBox="0 0 28 28" className="w-[62%] h-[62%]" fill="none">
          <path
            d="M14 3.5 L16.2 7 V17.5 H11.8 V7 Z"
            fill={active ? '#fde68a' : '#d97706'}
            stroke="#271608"
            strokeWidth="1.1"
          />
          <path d="M14 4.2 V17" stroke="#fffbeb" strokeWidth="0.9" opacity="0.85" />
          <path d="M8.5 18 H19.5" stroke="#fbbf24" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M14 19 V24" stroke="#b45309" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="14" cy="24.5" r="1.4" fill="#fef08a" />
        </svg>
      );
    case 'heal':
      return (
        <svg viewBox="0 0 28 28" className="w-[62%] h-[62%]" fill="none">
          <path
            d="M14 23.5 C14 23.5 5 17.6 5 11.2 C5 7.9 7.6 5.5 10.6 5.5 C12.5 5.5 13.5 6.5 14 7.7 C14.5 6.5 15.5 5.5 17.4 5.5 C20.4 5.5 23 7.9 23 11.2 C23 17.6 14 23.5 14 23.5 Z"
            fill={active ? '#f43f5e' : '#9f1239'}
            stroke={active ? '#fecdd3' : '#e11d48'}
            strokeWidth="1.3"
          />
          {/* Subtle fracture/pulse line matching the crimson heart icon */}
          <path
            d="M14 8.2 L12.6 12.6 L15.4 14.4 L13.6 19.2"
            stroke="#fff1f2"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 28 28" className="w-[62%] h-[62%]" fill="none">
          <path
            d="M14 3.5 L22.2 6.8 V13.6 C22.2 18.8 18.5 22.8 14 24.6 C9.5 22.8 5.8 18.8 5.8 13.6 V6.8 Z"
            fill={active ? '#2563eb' : '#1e3a5f'}
            stroke={active ? '#bfdbfe' : '#93c5fd'}
            strokeWidth="1.4"
          />
          <path
            d="M14 6.5 L19.2 8.8 V13.5 C19.2 17 16.8 19.7 14 21 C11.2 19.7 8.8 17 8.8 13.5 V8.8 Z"
            fill={active ? '#60a5fa' : '#334155'}
            stroke="#e0f2fe"
            strokeWidth="0.9"
            opacity="0.85"
          />
          <path d="M14 6.8 V20.8 M10 12.2 H18" stroke="#eff6ff" strokeWidth="1.1" opacity="0.85" />
        </svg>
      );
    case 'lightning':
      return (
        <svg viewBox="0 0 28 28" className="w-[64%] h-[64%]" fill="none">
          <path
            d="M16.2 3 L7.6 14.8 H13.4 L11.4 25 L20.8 12.6 H14.8 Z"
            fill={active ? '#7dd3fc' : '#64748b'}
            stroke={active ? '#ffffff' : '#bae6fd'}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M15.1 6 L10.2 13.8 H14.1 L12.7 21.4 L18.3 13.6 H14.3 Z"
            fill={fillCol}
            opacity={active ? 0.9 : 0.65}
          />
        </svg>
      );
    case 'curse':
      return (
        <svg viewBox="0 0 28 28" className="w-[68%] h-[68%]" fill="none">
          {/* Curved Demon Horns */}
          <path
            d="M7.8 10.5 C5.2 9.4 4.2 6.8 5.2 4.3 C6.5 6 7.8 7.2 9.4 7.8"
            fill={active ? '#c084fc' : '#6b21a8'}
            stroke={strokeCol}
            strokeWidth="1.1"
          />
          <path
            d="M20.2 10.5 C22.8 9.4 23.8 6.8 22.8 4.3 C21.5 6 20.2 7.2 18.6 7.8"
            fill={active ? '#c084fc' : '#6b21a8'}
            stroke={strokeCol}
            strokeWidth="1.1"
          />
          {/* Skull Dome & Jaw */}
          <path
            d="M14 6.5 C9.4 6.5 6.8 9.6 6.8 13.6 C6.8 16.2 8.2 18.2 9.8 19.4 V22.8 H18.2 V19.4 C19.8 18.2 21.2 16.2 21.2 13.6 C21.2 9.6 18.6 6.5 14 6.5 Z"
            fill={active ? '#e9d5ff' : '#9333ea'}
            stroke={active ? '#ffffff' : '#d8b4fe'}
            strokeWidth="1.2"
          />
          <circle cx="11.2" cy="13.8" r="1.8" fill="#1e0635" />
          <circle cx="16.8" cy="13.8" r="1.8" fill="#1e0635" />
          <circle cx="11.2" cy="13.8" r="0.7" fill="#f0abfc" />
          <circle cx="16.8" cy="13.8" r="0.7" fill="#f0abfc" />
          <path d="M12 20 V22.6 M14 20 V22.6 M16 20 V22.6" stroke="#1e0635" strokeWidth="1.2" />
        </svg>
      );
  }
}

interface CardScrollWheelProps {
  selectedIndex: number;
  alignLeft?: boolean;
  anchorOffsetX?: number;
  anchorOffsetY?: number;
  compact?: boolean;
}

/**
 * Visual-only dark-fantasy hexagonal curved scroll wheel displayed beside a field card
 * when scrolled. Does not trigger any combat or card activation.
 */
export const CardScrollWheel: React.FC<CardScrollWheelProps> = ({
  selectedIndex,
  alignLeft = false,
  anchorOffsetX = 0,
  anchorOffsetY = 0,
  compact = false,
}) => {
  const safeIndex =
    ((selectedIndex % SCROLL_WHEEL_SLOTS.length) + SCROLL_WHEEL_SLOTS.length) %
    SCROLL_WHEEL_SLOTS.length;

  return (
    <div
      data-testid="card-scroll-wheel"
      data-selected-index={safeIndex}
      data-selected-mode={SCROLL_WHEEL_SLOTS[safeIndex].id}
      aria-hidden="true"
      style={{
        transform: `translate3d(${alignLeft ? -anchorOffsetX : anchorOffsetX}px, ${anchorOffsetY}px, 88px) translateY(-50%) scale(var(--scroll-wheel-scale, 1))`,
        opacity: 'var(--scroll-wheel-opacity, 1)' as unknown as number,
        transformOrigin: alignLeft ? 'right center' : 'left center',
      }}
      className={`pointer-events-none absolute top-1/2 z-[85] select-none transition-transform duration-150 ${
        alignLeft ? 'right-[calc(100%+4px)]' : 'left-[calc(100%+4px)]'
      }`}
    >
      <div
        className={`animate-scroll-wheel relative flex flex-col items-center gap-1.5 py-1 ${
          compact ? 'scale-[0.82]' : 'scale-95 sm:scale-100'
        }`}
      >
        {/* Curved Metallic Dark-Bronze Arc Rail */}
        <svg
          viewBox="0 0 64 210"
          className={`pointer-events-none absolute -top-1 -bottom-1 w-14 h-[calc(100%+8px)] ${
            alignLeft ? 'right-0 -scale-x-100' : 'left-0'
          }`}
          fill="none"
        >
          <path
            d="M 10 18 Q 52 105 10 192"
            stroke="#0d0b0e"
            strokeWidth="6.5"
            strokeLinecap="round"
            opacity="0.92"
          />
          <path
            d="M 10 18 Q 52 105 10 192"
            stroke="#786346"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.9"
          />
          <path
            d="M 10 18 Q 52 105 10 192"
            stroke="#d4a964"
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.7"
          />
        </svg>

        {SCROLL_WHEEL_SLOTS.map((slot, idx) => {
          const isSelected = idx === safeIndex;
          const xCurve = ARC_X_OFFSETS[idx] ?? 0;
          const tx = alignLeft ? -xCurve : xCurve;

          return (
            <div
              key={slot.id}
              data-testid={`scroll-wheel-node-${slot.id}`}
              data-selected={isSelected ? 'true' : 'false'}
              style={{
                transform: `translateX(${tx}px) scale(${isSelected ? 1.26 : 0.94})`,
                filter: isSelected
                  ? `drop-shadow(0 0 12px ${slot.glow}) drop-shadow(0 4px 10px rgba(0,0,0,0.95))`
                  : 'drop-shadow(0 3px 6px rgba(0,0,0,0.9))',
              }}
              className="relative flex items-center justify-center transition-all duration-150"
            >
              {/* Outer Faceted Hexagonal Border Frame */}
              <div
                className="relative w-9 h-10 flex items-center justify-center"
                style={{
                  clipPath: HEX_CLIP,
                  background: isSelected
                    ? `linear-gradient(155deg, ${slot.secondary} 0%, ${slot.color} 55%, #190d26 100%)`
                    : 'linear-gradient(155deg, #717684 0%, #2c303a 55%, #171920 100%)',
                  padding: '2.5px',
                }}
              >
                {/* Inner Dark Beveled Hexagon Well */}
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{
                    clipPath: HEX_CLIP,
                    background: isSelected
                      ? `radial-gradient(circle at 50% 42%, ${slot.color}cc 0%, #1d102b 76%, #0c0812 100%)`
                      : 'radial-gradient(circle at 50% 35%, #2b2e37 0%, #171920 75%, #0e1015 100%)',
                  }}
                >
                  <WheelHexGlyph
                    id={slot.id}
                    active={isSelected}
                    color={slot.color}
                    secondary={slot.secondary}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};