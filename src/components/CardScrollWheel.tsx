import React, { useState } from 'react';
import type { CardData } from '../types/game';
import { PowerSocketIcon } from './PowerSocketIcon';

interface CardScrollWheelProps {
  card: CardData;
  compact?: boolean;
}

/**
 * Visual-only card wheel. Scrolling changes the highlighted socket, but does not
 * activate an ability yet. Activation will be added in a later step.
 */
export const CardScrollWheel: React.FC<CardScrollWheelProps> = ({ card, compact = false }) => {
  const socketIds = card.sockets.slice(0, 5);
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (socketIds.length === 0) return null;

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const direction = event.deltaY > 0 ? 1 : -1;
    setSelectedIndex((current) => (current + direction + socketIds.length) % socketIds.length);
  };

  return (
    <div
      className={`card-scroll-wheel absolute top-1/2 z-[60] -translate-y-1/2 ${
        compact ? '-right-[48px] scale-[0.7]' : '-right-[58px] scale-[0.86] sm:-right-[66px] sm:scale-100'
      }`}
      onWheel={handleWheel}
      role="listbox"
      aria-label={`${card.name} scroll wheel`}
      aria-activedescendant={`${card.id}-scroll-wheel-${selectedIndex}`}
    >
      <div className="relative flex flex-col items-center gap-1.5 py-2">
        <div aria-hidden="true" className="absolute top-4 bottom-4 w-1 rounded-full bg-[#211b19] shadow-[0_0_0_1px_#8b7352,0_0_10px_rgba(0,0,0,0.9)]" />
        {socketIds.map((socketId, index) => {
          const selected = index === selectedIndex;
          return (
            <div
              key={`${card.id}-scroll-wheel-${socketId}-${index}`}
              id={`${card.id}-scroll-wheel-${index}`}
              role="option"
              aria-selected={selected}
              className={`relative rounded-full p-1 transition-all duration-150 ${
                selected
                  ? 'scale-125 bg-[#17151a] shadow-[0_0_18px_rgba(251,191,36,0.8)] ring-2 ring-amber-300/90'
                  : 'opacity-85'
              }`}
            >
              <PowerSocketIcon socketId={socketId} size="sm" />
            </div>
          );
        })}
      </div>
    </div>
  );
};