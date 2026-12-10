import type { ArtPresetKey } from '../types/game';

export const BUNDLED_ART_URLS = {
  menuBg: '/src/assets/images/menu_dragon_bg_1796799136155.jpg',
  arenaBg: '/src/assets/images/battle_cavern_bg_1796799135508.jpg',
  cardBack: '/src/assets/images/card_back_ornate_1796811231060.jpg',
  deckEnemy: '/src/assets/images/deck_pile_enemy_1796811230999.jpg',
  deckPlayer: '/src/assets/images/deck_pile_player_1796811231491.jpg',
  graveyardPile: '/src/assets/images/graveyard_pile_skull_1796811231960.jpg',
} as const;

export const BUNDLED_CARD_ART: Partial<Record<ArtPresetKey, string>> = {
  'shadow-fiend': '/src/assets/images/art_shadow_fiend_1796799137070.jpg',
  'abyssal-titan': '/src/assets/images/art_abyssal_titan_1796799136909.jpg',
  'ember-drake': '/src/assets/images/art_ember_drake_1796799137265.jpg',
  'solar-valkyrie': '/src/assets/images/art_solar_valkyrie_1796799138209.jpg',
};

export const AI_ART_PROMPTS: Record<string, { prompt: string; aspectRatio: '1:1' | '16:9' | '3:4' }> = {
  'bg-menu': {
    aspectRatio: '16:9',
    prompt:
      'Dark fantasy painterly illustration of a colossal rocky crystal-horned shadow dragon looming in a dark cavern with glowing orange eyes and cyan forehead crystals',
  },
  'bg-arena': {
    aspectRatio: '16:9',
    prompt:
      'Moody underground dark fantasy cavern battlefield arena with cracked obsidian stone floor, glowing runes, torches, and dramatic rim lighting',
  },
  'card-back': {
    aspectRatio: '3:4',
    prompt:
      'Intricate dark fantasy trading card back featuring obsidian slate, hammered antiqued bronze and gold filigree corners, and a central embossed coiled dragon and arcane rune crest',
  },
  'deck-enemy': {
    aspectRatio: '3:4',
    prompt:
      'Dark fantasy enemy deck top plate featuring charred ironwood, antiqued bronze filigree, and a fiery amber-orange gemstone clutched by dragon claws',
  },
  'deck-player': {
    aspectRatio: '3:4',
    prompt:
      'Dark fantasy player deck top plate featuring weathered slate and bronze filigree framing a luminous sapphire-blue arcane rune diamond crystal',
  },
  'graveyard-pile': {
    aspectRatio: '3:4',
    prompt:
      'Gothic dark fantasy graveyard stone slab with carved granite filigree, a sculpted silver skull emblem, and faint violet underworld mist wisps',
  },
  'shadow-fiend': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Shadow Fiend, slate-scaled dragon beast with curved horns, glowing cyan forehead crystals, blazing orange eyes, and claws',
  },
  'abyssal-titan': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Abyssal Titan, muscular horned shadow demon warrior with bat wings, molten amber eyes, and glowing ember core in chest, emerald mist',
  },
  'ember-drake': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Inferno Drake, fierce obsidian magma dragon with glowing golden horns, lava cracks, and swirling fire embers',
  },
  'solar-valkyrie': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Crystal Guardian, armored valkyrie seraph in gilded dark bronze plate with luminous cyan-gold wings and runic greatsword',
  },
  'venom-hydra': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Venom Hydra, three-headed toxic emerald swamp serpent dragon with glowing acid fangs in a misty dark marsh',
  },
  'storm-archon': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Storm Archon, hooded arcane tempest sorcerer wreathed in crackling blue and gold lightning bolts in a dark storm sky',
  },
  'void-reaper': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Void Reaper, spectral shadow wraith assassin in tattered obsidian robes wielding a glowing violet crescent scythe',
  },
  'iron-colossus': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Iron Colossus, towering obsidian and bronze stone golem titan with molten forge runes glowing through cracked armor',
  },
  'frost-wraith': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Frost Wraith, undead glacial lich crowned with jagged ice spikes and glowing frostfire eyes in a frozen abyss',
  },
  'blood-knight': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Blood Knight, cursed crimson vanguard in spiked dark steel armor and blood-red cloak holding a runic greatsword',
  },
  'oracle-wyrm': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Oracle Wyrm, hooded serpent dragon coiled around floating glowing tarot cards and violet prophecy runes in a dark shrine',
  },
  'abyssal-oracle': {
    aspectRatio: '1:1',
    prompt:
      'Dark fantasy trading card portrait of Abyssal Oracle, hooded seer in tattered teal robes surrounded by floating glowing rune tablets and icy abyssal mist',
  },
};
