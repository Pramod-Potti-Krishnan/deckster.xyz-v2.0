// The design's example screens (KN-1 to KN-27) as props, for pictures and tests ONLY. Every document, fact and count here is an invented
// example from the design page; nothing imports this file in the product.
import type { KnowledgePreview } from "./screen"
import type { StudioProps, Fact, Lane } from "./studio"
import type { Conns, Usage } from "./model"

const ON = (): Conns => ({ drive: { st: "on", scope: { kind: "all" } }, ms: { st: "on", scope: { kind: "folders", names: ["Finance", "Weekly reports", "Team site: Stores"] } } })
const FOLDERS = ["Board papers", "Forecasting", "Store reports", "Personal", "Old projects"]
const USE: Usage = { decks: 14, mine: 9, search: 41, open: 63, facts: [38, 62], by: { drive: [9, 41, 22], ms: [7, 22, 16], box: [0, 0, 0], dbx: [0, 0, 0], pc: [0, 0, 0] } }

const FACTS: Fact[] = [
  { s: "Weekly forecast error fell from 24% to 15% in the pilot.", src: "drive", doc: "Forecast pilot results.pdf, page 4", why: "The main result of the pilot", big: "15%", cap: "Weekly forecast error, down from 24%" },
  { s: "Out-of-stock events dropped by 18% in the test stores.", src: "drive", doc: "Forecast pilot results.pdf, page 6", why: "A second result of the pilot", big: "18%", cap: "Fewer out-of-stock events in the test stores" },
  { s: "Fresh waste is 6.1% of fresh sales.", src: "ms", doc: "Weekly waste report.xlsx, sheet 1", why: "Newer than the 7.2% in your last deck", big: "6.1%", cap: "Fresh waste, as a share of fresh sales",
    old: { name: "Fresh waste", was: "7.2%", now: "6.1%", wasSrc: "Fresh range review.pptx, slide 8, 18 Nov", nowSrc: "Weekly waste report.xlsx, today", wasCite: "Fresh range review, slide 8", line: "Fresh waste was 7.2% in your last deck. The latest report says 6.1%." } },
  { s: "The review board decides on the rollout in January.", src: "ms", doc: "Board pack, September.pptx, page 11", why: "The decision this deck asks for", big: "January", cap: "The board decides on the rollout" },
  { s: "Better forecasts are linked with lower grocery waste.", src: "web", doc: "Grocery waste benchmarks, trade body", why: "Shows that your result fits the sector", big: "Less waste", cap: "Follows better forecasts" },
  { s: "Three years of weekly sales are enough for a forecast.", src: "web", doc: "Sales forecasting methods, university page", why: "Answers a question the board may ask", big: "3 years", cap: "Of weekly sales are enough" },
  { s: "Food prices rose more slowly this autumn.", src: "web", doc: "Food price index, statistics office", why: "Background for the sales figures", big: "Slower", cap: "Food price rises this autumn" },
]
const BRIEF = "A board update on the forecasting pilot, 8 slides"
const LANES: Lane[] = [
  { icon: "web", title: "The web", text: "9 pages read", pct: 99, done: false },
  { icon: "drive", title: "Google Drive", text: "1,240 files searched, 1 opened", pct: 89, done: false },
  { icon: "folder", title: "OneDrive & SharePoint", text: "Searching 3 folders you chose", pct: 73, done: false },
  { icon: "deck", title: "Your Deckster decks", text: "2 decks, 1 used", pct: 100, done: true },
]
const SLIDE = { title: "The pilot cut errors and empty shelves", sub: "Results from the pilot and the latest weekly report", of: "Slide 3 of 8, Forecasting pilot: board update", facts: [0, 1, 2] }
const found = (extra: Partial<StudioProps> = {}): StudioProps => ({ stage: "found", brief: BRIEF, facts: FACTS, on: { toggle: () => undefined, build: () => undefined, again: () => undefined, keepOld: () => undefined, names: () => undefined }, ...extra })

export type Screen = { k: string; title: string; dark?: boolean; narrow?: boolean } & ({ page: KnowledgePreview } | { studio: StudioProps })
const P = (k: string, title: string, page: KnowledgePreview, o: { dark?: boolean; narrow?: boolean } = {}): Screen => ({ k, title, page: { conns: ON(), usage: USE, folders: FOLDERS, ...page }, ...o })
const S = (k: string, title: string, studio: StudioProps, o: { dark?: boolean; narrow?: boolean } = {}): Screen => ({ k, title, studio, ...o })

export const SCREENS: Screen[] = [
  P("KN-1", "First visit", { conns: {} }),
  P("KN-2", "Connect a source", { dlg: "add", conns: { drive: { st: "on", scope: { kind: "all" } } } }),
  P("KN-3", "Before you sign in", { dlg: "ask", src: "drive", conns: {} }),
  P("KN-4", "The whole drive", { dlg: "fold", src: "drive", conns: {}, fold: { all: true, picked: [] } }),
  P("KN-5", "Only some folders", { dlg: "fold", src: "drive", conns: {}, fold: { all: false, picked: [0, 1, 2] } }),
  P("KN-6", "Your sources", {}),
  P("KN-7", "One source", { view: "source", src: "ms" }),
  P("KN-8", "What Deckster may see", { dlg: "see" }),
  S("KN-9", "Studio: one search", { stage: "look", brief: BRIEF, lanes: LANES }),
  S("KN-10", "Studio: what fits", found()),
  S("KN-11", "Studio: two numbers", found({ dlg: "num" })),
  S("KN-12", "Studio: how Deckster chose", found({ dlg: "why", whyAbout: "the forecasting pilot or the board" })),
  S("KN-13", "Studio: the slide", { stage: "build", brief: BRIEF, facts: FACTS, slide: SLIDE, on: { seeSlides: () => undefined } }),
  S("KN-14", "Studio: one source did not answer", found({ facts: FACTS.filter(f => f.src !== "ms"), missing: "OneDrive & SharePoint" })),
  S("KN-15", "Studio: nothing in your documents", { stage: "none", brief: "A short deck on parking at our stores", searched: "Google Drive and OneDrive & SharePoint", nothingAbout: "parking", on: { useWeb: () => undefined, connectAnother: () => undefined } }),
  P("KN-16", "Use: this month in numbers", { view: "stats" }),
  S("KN-17", "Before you share a deck", { stage: "build", brief: BRIEF, facts: FACTS, slide: SLIDE, dlg: "pub", showNames: true, on: { seeSlides: () => undefined, names: () => undefined } }),
  P("KN-18", "Use, before anything is connected", { view: "stats", conns: {} }),
  P("KN-19", "Access has ended", { view: "source", src: "drive", conns: { ...ON(), drive: { st: "ended", scope: { kind: "all" } } } }),
  P("KN-20", "Your company has to allow it", { view: "source", src: "box", conns: { ...ON(), box: { st: "admin", scope: { kind: "folders", names: [] } } } }),
  P("KN-21", "Connecting this computer", { dlg: "ask", src: "pc" }),
  P("KN-22", "A source, paused", { view: "source", src: "drive", conns: { ...ON(), drive: { st: "pause", scope: { kind: "all" } } } }),
  P("KN-23", "Disconnect", { view: "source", src: "drive", dlg: "cut" }),
  P("KN-24", "Disconnected, with Undo", { conns: { ms: ON().ms }, toast: { text: "Google Drive is disconnected", undo: true } }),
  P("KN-25", "Privacy and control", { dlg: "mine" }),
  P("KN-26", "Disconnect every source", { dlg: "wipe" }),
  P("KN-27", "The page could not load", { view: "fail", conns: {} }),
]
export const DARK = [7, 10, 11, 17] // KN-7, 10, 11, 17 as the design lists them (X0.dark = [6,9,10,16] zero-based)
export const NARROW = [2, 7, 8, 11, 17] // KN-2, 7, 8, 11, 17 (X0.narrow = [1,6,7,10,16])
