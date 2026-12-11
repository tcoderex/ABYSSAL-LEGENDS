import type { VisualArtAura } from '../game/effectVisuals';

type EffectAuraOverlayVariant = 'board' | 'hero' | 'preview';

interface EffectAuraOverlayProps {
  aura: VisualArtAura;
  variant: EffectAuraOverlayVariant;
}

const overlayShape: Record<
  EffectAuraOverlayVariant,
  { art: string; wash: string; ring: string }
> = {
  board: {
    art: 'rounded-t-[24px] sm:rounded-t-[26px] rounded-b-[11px]',
    wash: 'rounded-t-[24px] sm:rounded-t-[26px] rounded-b-[11px]',
    ring: '-inset-1.5 rounded-t-[28px] sm:rounded-t-[30px] rounded-b-[15px]',
  },
  hero: {
    art: 'rounded-[10px]',
    wash: 'rounded-[10px]',
    ring: '-inset-1.5 rounded-[14px]',
  },
  preview: {
    art: 'rounded-[20px]',
    wash: 'rounded-[20px]',
    ring: '-inset-2.5 rounded-[28px]',
  },
};

export function EffectAuraOverlay({ aura, variant }: EffectAuraOverlayProps) {
  const shape = overlayShape[variant];

  return (
    <>
      <div
        aria-hidden="true"
        data-testid="effect-art-overlay"
        className={`pointer-events-none absolute inset-0 z-30 mix-blend-screen ${shape.art}`}
        style={{ background: aura.art, opacity: 0.38 }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-30 mix-blend-screen animate-pulse ${shape.wash}`}
        style={{ background: aura.wash }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute z-40 animate-pulse border-2 ${shape.ring}`}
        style={{
          borderColor: aura.ring,
          boxShadow: aura.glow,
        }}
      />
    </>
  );
}
