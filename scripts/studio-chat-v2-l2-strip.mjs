// PK-2012-L2 (DECK-1, 21 Dec 2026): PK's rulings on the Studio chat (Advanced options default to Web search on, Deep research and Your knowledge off; the welcome heading is 28 px).
// Two older proofs pinned the earlier values, so a few lines each had to change in place. This file holds [the text a line has now, the text it had before] so that the proofs that hold those
// two files to their earlier text (slice D's "K's test is untouched", slice B's byte-for-byte check of D's test) can put the lines back first. Plain data and one function; nothing is read from disk here.

export const CHAT_V2_L2_REWRITES = {
  "scripts/test-studio-chat-v2.mjs": [
    [
      "//      gets Web search on and the other two off, a locked deck is left alone, \"Your knowledge\" waits for its access, a change made elsewhere is followed; + menu rows, side pickers, chips, Stop, microphone;",
      "//      gets all three switches on, a locked deck is left alone, \"Your knowledge\" waits for its access, a change made elsewhere is followed; + menu rows, side pickers, chips, Stop, microphone;"
    ],
    [
      "  eq(L.CHAT_V2_WORDS.footnote, 'Web search is on by default. Changes apply to this deck; we remember them for next time.', 'the footnote')",
      "  eq(L.CHAT_V2_WORDS.footnote, 'On by default. Changes apply to this deck; we remember them for next time.', 'the footnote')"
    ],
    [
      "  deepEq(L.CHAT_V2_DEFAULT_PREFS, { speed: 'auto', web: true, deep: false, knowledge: false }, 'defaults: Web search on, Deep research and Your knowledge off, the speed left to Deckster (PK-2012-L2)')",
      "  deepEq(L.CHAT_V2_DEFAULT_PREFS, { speed: 'auto', web: true, deep: true, knowledge: true }, 'defaults: all three on, the speed left to Deckster')"
    ],
    [
      "  deepEq(L.chatV2ReadPrefs(st, 'a1', 'd1'), { prefs: { speed: 'auto', web: true, deep: false, knowledge: false }, from: 'default' }, 'nothing stored: defaults')",
      "  deepEq(L.chatV2ReadPrefs(st, 'a1', 'd1'), { prefs: { speed: 'auto', web: true, deep: true, knowledge: true }, from: 'default' }, 'nothing stored: defaults')"
    ],
    [
      "  match(speed, /Web search is on by default\\. Changes apply to this deck; we remember them for next time\\./, 'the footnote')",
      "  match(speed, /On by default\\. Changes apply to this deck; we remember them for next time\\./, 'the footnote')"
    ],
    [
      "  deepEq([p1.web, p1.deep, p1.knowledge], [true, false, false], 'a fresh account: Web search on, the other two off by default, through the page\\'s own handlers')",
      "  deepEq([p1.web, p1.deep, p1.knowledge], [true, true, true], 'a fresh account: all three switches on by default, through the page\\'s own handlers')"
    ],
    [
      "  deepEq(p1.calls, [['web', true]], 'one step at a time')",
      "  deepEq(p1.calls, [['deep', true], ['knowledge', true]], 'one step at a time')"
    ],
    [
      "  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'auto', web: true, deep: false, knowledge: false }, 'the deck\\'s choice is kept')",
      "  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'auto', web: true, deep: true, knowledge: true }, 'the deck\\'s choice is kept')"
    ],
    [
      "  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'fast', web: false, deep: false, knowledge: false }, 'kept for the deck')",
      "  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'fast', web: false, deep: false, knowledge: true }, 'kept for the deck')"
    ],
    [
      "  deepEq([p2.web, p2.deep, p2.knowledge, p2.level], [false, false, false, 'fast'], 'a new deck starts from the last choice (switches and speed)')",
      "  deepEq([p2.web, p2.deep, p2.knowledge, p2.level], [false, false, true, 'fast'], 'a new deck starts from the last choice (switches and speed)')"
    ],
    [
      "  deepEq([p3.web, p3.deep, p3.knowledge], [false, false, false], 'a deck gets its own choice back')",
      "  deepEq([p3.web, p3.deep, p3.knowledge], [false, false, true], 'a deck gets its own choice back')"
    ],
    [
      "  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'fast', web: true, deep: true, knowledge: false }, 'a change made outside the menu is this deck\\'s choice too')",
      "  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'fast', web: true, deep: true, knowledge: true }, 'a change made outside the menu is this deck\\'s choice too')"
    ],
    [
      "  deepEq([p3.web, p3.deep, p3.calls.filter(c => c[0] !== 'level').length], [true, true, 2], 'and is not undone (the two calls were the deck\\'s own choice coming back)')",
      "  deepEq([p3.web, p3.deep, p3.calls.filter(c => c[0] !== 'level').length], [true, true, 1], 'and is not undone (the one call was the deck\\'s own choice coming back)')"
    ],
    [
      "  const store5 = memoryStorage() // a deck that kept Your knowledge on (the default is off since PK-2012-L2)\n  store5.setItem('deckster.studio-chat-v2.prefs.v1.acct-1', JSON.stringify({ decks: { 'deck-1': { speed: 'auto', web: true, deep: true, knowledge: true } }, order: ['deck-1'] }))\n",
      ""
    ],
    [
      "  const m5 = mount(BoxRun, p5.props, store5)",
      "  const m5 = mount(BoxRun, p5.props, memoryStorage())"
    ],
    [
      "  [LIB, \"speed: 'auto', web: true, deep: false, knowledge: false\", \"speed: 'auto', web: true, deep: true, knowledge: true\", 'all three on by default (PK-2012-L2 ruled only Web search on)', libSuite],",
      "  [LIB, \"speed: 'auto', web: true, deep: true, knowledge: true\", \"speed: 'auto', web: true, deep: false, knowledge: false\", 'not all on by default', libSuite],"
    ]
  ],
  "scripts/test-studio-chat-v2-mid-d.mjs": [
    [
      "import { stripChatV2L2 } from './studio-chat-v2-l2-strip.mjs' // PK-2012-L2: the few lines PK's rulings changed in K's test come back first\n",
      ""
    ],
    [
      "  eq(stripChatV2L2(KTEST, read(KTEST)), baseSource(KTEST) ?? read(KTEST), \"K's test is untouched (PK-2012-L2's lines put back first)\")",
      "  eq(read(KTEST), baseSource(KTEST) ?? read(KTEST), \"K's test is untouched\")"
    ],
    [
      "  match(decl(heading, 'font'), /^600 28px\\/1\\.25 \"Source Serif 4\", Georgia/, 'the heading: 28 px, 600, serif (PK-2012-L2)')",
      "  match(decl(heading, 'font'), /^600 19px\\/1\\.3 \"Source Serif 4\", Georgia/, 'the heading: 19 px, 600, serif')"
    ],
    [
      "  ['font: 600 28px/1.25 \"Source Serif 4\"', 'font: 600 16px/1.25 \"Source Serif 4\"', 'a small heading'],",
      "  ['font: 600 19px/1.3 \"Source Serif 4\"', 'font: 600 16px/1.3 \"Source Serif 4\"', 'a small heading'],"
    ]
  ]
}

/** The file with this ruling's changed lines put back to what they were; any other file is returned as it is. */
export function stripChatV2L2(rel, text) {
  if (typeof text !== 'string') return text
  let out = text
  for (const [now, was] of CHAT_V2_L2_REWRITES[rel] || []) out = out.split(now).join(was)
  return out
}
