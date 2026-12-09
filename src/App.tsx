import { useCallback, useEffect, useState } from 'react';
import type { AppScreen, BattleDecksState, CardData, GameSettings, PlayMode } from './types/game';
import {
  loadPersistedBattleDecks,
  loadPersistedCards,
  loadPersistedDeck,
  loadPersistedSettings,
  savePersistedBattleDecks,
  savePersistedCards,
  savePersistedDeck,
  savePersistedSettings,
} from './game/cardLogic';
import { AI_ART_PROMPTS } from './data/artRegistry';
import {
  getAllCachedArt,
  removeCachedArt,
  requestGeneratedArt,
  setCachedArt,
} from './utils/imageCache';
import { soundEngine } from './audio/soundEngine';
import { MainMenu } from './components/MainMenu';
import { OptionsModal } from './components/OptionsModal';
import { PlayModeModal } from './components/PlayModeModal';
import { CardsLibraryView } from './components/CardsLibraryView';
import { CreateCardView } from './components/CreateCardView';
import { DeckEditView } from './components/DeckEditView';
import { DeckEditSelectView } from './components/DeckEditSelectView';
import { BattleDeckBuilderView } from './components/BattleDeckBuilderView';
import { BattleArenaView } from './components/BattleArenaView';
import { TacticalBattleView } from './components/TacticalBattleView';

export default function App() {
  const [cards, setCards] = useState<CardData[]>(() => loadPersistedCards());
  const [chosenHeroIds, setChosenHeroIds] = useState<string[]>(() =>
    loadPersistedDeck(loadPersistedCards())
  );
  const [settings, setSettings] = useState<GameSettings>(() => loadPersistedSettings());
  const [battleDecks, setBattleDecks] = useState<BattleDecksState>(() =>
    loadPersistedBattleDecks(
      loadPersistedCards(),
      loadPersistedDeck(loadPersistedCards())[0]
    )
  );
  const [cachedArtMap, setCachedArtMap] = useState<Record<string, string>>({});
  const [artCacheReady, setArtCacheReady] = useState(false);

  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const auto = params.get('autostart');
      if (auto === 'battle') return 'battle-grid';
      if (auto === '1' || auto === 'duel') return 'battle';
    }
    return 'title';
  });
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [playModeOpen, setPlayModeOpen] = useState(false);

  // Hydrate IndexedDB artwork cache on startup
  useEffect(() => {
    let active = true;
    (async () => {
      const existing = await getAllCachedArt();
      if (!active) return;
      setCachedArtMap(existing);
      setArtCacheReady(true);
    })();

    return () => {
      active = false;
    };
  }, []);

  // Apply sound volume and ambient soundscape scene on mount and change
  useEffect(() => {
    soundEngine.setVolume(settings.soundVolume);
    soundEngine.setAmbientEnabled(settings.ambientEnabled);
  }, [settings.soundVolume, settings.ambientEnabled]);

  useEffect(() => {
    if (screen === 'battle' || screen === 'battle-grid') {
      soundEngine.setAmbientScene('battle');
    } else if (screen === 'title') {
      soundEngine.setAmbientScene('menu');
    } else {
      soundEngine.setAmbientScene('off');
    }
  }, [screen]);

  // Sync body state attribute
  useEffect(() => {
    if (screen === 'title') {
      document.body.dataset.state = 'title';
    } else if (screen !== 'battle' && screen !== 'battle-grid') {
      document.body.dataset.state = 'menu';
    }
  }, [screen]);

  const handleRegenerateArt = useCallback(async (key: string, prompt: string) => {
    const spec = AI_ART_PROMPTS[key];
    const ratio = spec?.aspectRatio ?? '1:1';
    const url = await requestGeneratedArt(prompt || spec?.prompt || key, ratio);
    await setCachedArt(key, url);
    setCachedArtMap((prev) => ({ ...prev, [key]: url }));
  }, []);

  const handleUploadArtKey = useCallback(async (key: string, dataUrl: string) => {
    await setCachedArt(key, dataUrl);
    setCachedArtMap((prev) => ({ ...prev, [key]: dataUrl }));
  }, []);

  const handleResetArtKey = useCallback(async (key: string) => {
    await removeCachedArt(key);
    setCachedArtMap((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const handleUpdateSettings = (next: GameSettings) => {
    setSettings(next);
    savePersistedSettings(next);
  };

  const handleSaveCustomCard = (newCard: CardData) => {
    setCards((prev) => {
      const updated = [newCard, ...prev];
      savePersistedCards(updated);
      return updated;
    });
  };

  const handleDeleteCustomCard = (cardId: string) => {
    setCards((prev) => {
      const updated = prev.filter((c) => c.id !== cardId);
      savePersistedCards(updated);
      setChosenHeroIds((prevDeck) => {
        const filtered = prevDeck.filter((id) => id !== cardId);
        const fallback = filtered.length > 0 ? filtered : [updated[0]?.id].filter(Boolean);
        savePersistedDeck(fallback);
        return fallback;
      });
      setBattleDecks((prev) => {
        const next: BattleDecksState = {
          decks: prev.decks.map((deck) => ({
            ...deck,
            leadHeroId:
              deck.leadHeroId === cardId ? updated[0]?.id ?? '' : deck.leadHeroId,
            cardIds: deck.cardIds.filter((id) => id !== cardId),
          })),
          equippedIndex: Math.min(prev.equippedIndex, Math.max(0, prev.decks.length - 1)),
        };
        savePersistedBattleDecks(next);
        return next;
      });
      return updated;
    });
  };

  const handleSaveDeck = (ids: string[]) => {
    setChosenHeroIds(ids);
    savePersistedDeck(ids);
  };

  const handlePersistBattleDecks = (state: BattleDecksState) => {
    setBattleDecks(state);
    savePersistedBattleDecks(state);
  };

  const equippedBattleDeck = battleDecks.decks[battleDecks.equippedIndex];

  const handleToggleMute = () => {
    const nextVol = settings.soundVolume === 0 ? 70 : 0;
    handleUpdateSettings({ ...settings, soundVolume: nextVol });
  };

  const handleToggleAmbient = () => {
    handleUpdateSettings({ ...settings, ambientEnabled: !settings.ambientEnabled });
  };

  const handleSelectPlayMode = (mode: PlayMode) => {
    setPlayModeOpen(false);
    setScreen(mode === 'battle' ? 'battle-grid' : 'battle');
  };

  if (!artCacheReady) {
    return (
      <div className="min-h-screen w-full bg-[#090b10] flex flex-col items-center justify-center p-6 text-center">
        <div className="fantasy-panel rounded-xl px-8 py-6 space-y-2">
          <div className="font-display text-xl font-bold tracking-[0.18em] text-[#f3cf88]">
            ABYSSAL LEGENDS
          </div>
          <p className="text-xs text-[#b8aa93]">Awakening dark fantasy archives...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {screen === 'title' && (
        <MainMenu
          adminActivated={settings.adminActivated}
          chosenHeroCount={chosenHeroIds.length}
          menuBackgroundUrl={cachedArtMap['bg-menu']}
          onStartPlay={() => {
            soundEngine.playModalOpen();
            setPlayModeOpen(true);
          }}
          onDeckEdit={() => setScreen('deck-edit-select')}
          onOpenOptions={() => {
            soundEngine.playModalOpen();
            setOptionsOpen(true);
          }}
          onOpenCreateCard={() => setScreen('create-card')}
          onOpenLibraries={() => setScreen('libraries')}
        />
      )}

      {screen === 'libraries' && (
        <CardsLibraryView
          cards={cards}
          cachedArtMap={cachedArtMap}
          onRegenerateArt={handleRegenerateArt}
          onUploadArtKey={handleUploadArtKey}
          onResetArtKey={handleResetArtKey}
          onBack={() => setScreen('title')}
          onDeleteCustomCard={handleDeleteCustomCard}
        />
      )}

      {screen === 'create-card' && (
        <CreateCardView
          cachedArtMap={cachedArtMap}
          onSaveCard={handleSaveCustomCard}
          onBack={() => setScreen('title')}
          onGoToLibrary={() => setScreen('libraries')}
        />
      )}

      {screen === 'deck-edit-select' && (
        <DeckEditSelectView
          cards={cards}
          cachedArtMap={cachedArtMap}
          chosenHeroCount={chosenHeroIds.length}
          battleDeckSummary={
            equippedBattleDeck
              ? `${equippedBattleDeck.name} · ${equippedBattleDeck.cardIds.length} CARDS`
              : undefined
          }
          menuBackgroundUrl={cachedArtMap['bg-menu']}
          onBack={() => setScreen('title')}
          onSelectDuel={() => setScreen('deck-edit')}
          onSelectBattle={() => setScreen('battle-deck-edit')}
        />
      )}

      {screen === 'deck-edit' && (
        <DeckEditView
          cards={cards}
          chosenHeroIds={chosenHeroIds}
          cachedArtMap={cachedArtMap}
          onSaveDeck={handleSaveDeck}
          onBack={() => setScreen('deck-edit-select')}
          onStartBattle={(ids) => {
            handleSaveDeck(ids);
            soundEngine.playModalOpen();
            setPlayModeOpen(true);
          }}
        />
      )}

      {screen === 'battle-deck-edit' && (
        <BattleDeckBuilderView
          cards={cards}
          cachedArtMap={cachedArtMap}
          battleDecks={battleDecks}
          onPersist={handlePersistBattleDecks}
          onBack={() => setScreen('deck-edit-select')}
          onEnterBattle={(state) => {
            handlePersistBattleDecks(state);
            setScreen('battle-grid');
          }}
        />
      )}

      {screen === 'battle' && (
        <BattleArenaView
          allCards={cards}
          chosenHeroIds={chosenHeroIds}
          cachedArtMap={cachedArtMap}
          settings={settings}
          onToggleMute={handleToggleMute}
          onToggleAmbient={handleToggleAmbient}
          onExitToMenu={() => setScreen('title')}
          onGameStateChange={(state) => {
            document.body.dataset.state = state;
          }}
        />
      )}

      {screen === 'battle-grid' && (
        <TacticalBattleView
          key={
            equippedBattleDeck
              ? `${equippedBattleDeck.leadHeroId}|${equippedBattleDeck.cardIds.join(',')}`
              : 'default-battle-deck'
          }
          allCards={cards}
          chosenHeroIds={chosenHeroIds}
          battleDeckCardIds={equippedBattleDeck?.cardIds}
          battleLeadHeroId={equippedBattleDeck?.leadHeroId}
          cachedArtMap={cachedArtMap}
          settings={settings}
          onExitToMenu={() => setScreen('title')}
          onGameStateChange={(state) => {
            document.body.dataset.state = state;
          }}
        />
      )}

      <PlayModeModal
        isOpen={playModeOpen}
        chosenHeroCount={chosenHeroIds.length}
        onSelectMode={handleSelectPlayMode}
        onClose={() => setPlayModeOpen(false)}
      />

      <OptionsModal
        isOpen={optionsOpen}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onClose={() => setOptionsOpen(false)}
        onOpenCreateCard={() => {
          setOptionsOpen(false);
          setScreen('create-card');
        }}
        onOpenLibraries={() => {
          setOptionsOpen(false);
          setScreen('libraries');
        }}
      />
    </>
  );
}
