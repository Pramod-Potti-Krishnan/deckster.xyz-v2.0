/**
 * Deck identity — who is presenting (contract G3).
 *
 * See documents/DECK_IDENTITY_FOOTER_CONTRACT.md §1. The frontend is the ONLY
 * author of this object: Director never invents any of these values and never
 * restamps the date. Every field is optional, an empty string is treated as
 * absent, and **no layer may substitute a placeholder** ("Presenter Name",
 * "Your Company", "AI-Generated Presentation"). Absent means absent.
 *
 * Inputs today:
 *   - `presenter`    → the signed-in NextAuth profile name (`session.user.name`)
 *   - `company` / `confidentiality` / `logo_url`
 *                    → an optional Builder form, persisted per browser in
 *                      localStorage under DECK_IDENTITY_STORAGE_KEY
 *   - `date`         → today, local, ISO `YYYY-MM-DD`
 *
 * Everything here is pure and side-effect free apart from the two storage
 * helpers, which tolerate SSR and a throwing/blocked storage.
 */

export type DeckIdentitySource = 'profile' | 'form' | 'probe';

/** The wire object attached to `user_message.data.deck_identity`. */
export interface DeckIdentity {
  presenter?: string;
  company?: string;
  date?: string;
  confidentiality?: string;
  logo_url?: string;
  logo_source?: 'profile' | 'explicit'; // CARD4-FIRM-LOGO
  source: DeckIdentitySource;
}

/**
 * The one deck-wide chrome footer (contract G2, §1). The frontend never
 * authors this — Director composes it from `deck_identity` and echoes it back
 * on `slide_context.payload.deck.footer`; this type exists so the settings
 * panel can seed from the package.
 */
export interface DeckFooterConfig {
  /** Only Layout's five substitutions: {title} {page} {total} {date} {author}. */
  template?: string;
  values?: {
    title?: string;
    date?: string;
    author?: string;
    confidentiality?: string;
  };
  page_numbers?: boolean;
  logo_url?: string | null;
}

/** Three-state per-deck logo choice (Card 4C): inherit from Brand Kit/Profile, explicit own-storage asset, or explicit clear. */ // CARD4-FIRM-LOGO
export type DeckIdentityLogoMode = 'inherit' | 'explicit' | 'clear'; // CARD4-FIRM-LOGO

/** The three fields the optional Builder form owns. */
export interface DeckIdentityForm {
  company?: string;
  confidentiality?: string;
  logoUrl?: string;
  logoMode?: DeckIdentityLogoMode; // CARD4-FIRM-LOGO
}

export const DECK_IDENTITY_STORAGE_KEY = 'deckster.deck_identity.v1';

/**
 * Fired on `window` after a successful write so any mounted `useDeckIdentity`
 * recomputes immediately. (The native `storage` event only fires in *other*
 * tabs, so the writing tab needs its own signal.)
 */
export const DECK_IDENTITY_FORM_EVENT = 'deckster:deck-identity-form-changed';

/**
 * Values that mean "nothing was filled in". Substituting any of these would
 * break G3's acceptance ("an empty profile field falls back to the default,
 * never to a placeholder"), so we drop them on the way in as well as never
 * producing them ourselves.
 */
const PLACEHOLDER_VALUES: ReadonlySet<string> = new Set([
  'presenter name',
  'presenter',
  'your name',
  'your company',
  'your organisation',
  'your organization',
  'company name',
  'organisation name',
  'organization name',
  'ai-generated presentation',
  'untitled',
  'untitled presentation',
  'n/a',
  'tbd',
]);

/**
 * Zero-width and BOM characters: invisible on screen but enough to make a
 * value non-empty and to slip past the placeholder set. Stripped first so a
 * paste of "​" reads as empty and "Presenter​ Name" still matches.
 */
const ZERO_WIDTH = /[​-‍﻿]/g;

/**
 * Trim; return undefined for empty, non-string, or placeholder text.
 *
 * Normalises before the placeholder check — zero-width characters removed and
 * internal whitespace runs collapsed to one space — so "Presenter  Name" and
 * "Presenter\tName" are caught by the same set as "Presenter Name". The
 * normalised form is what gets returned and sent.
 */
export function cleanIdentityValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
  if (!normalized) return undefined;
  if (PLACEHOLDER_VALUES.has(normalized.toLowerCase())) return undefined;
  return normalized;
}

/**
 * The contract calls `logo_url` an "optional https URL". Anything that is not
 * an https:// URL is dropped rather than forwarded — a broken or `javascript:`
 * value would travel all the way to Layout's derivative logo.
 *
 * Embedded credentials (`https://user:pass@host/…`) are dropped too: they are
 * never what someone means by a logo, they leak a secret into the package and
 * into every downstream log, and `user@host` is also the classic way to make a
 * hostile URL read as a trusted one.
 */
// CARD4-FIRM-LOGO START
const CARD4_FIRM_LOGO_PREFIX = '/storage/v1/object/public/firm-logos/';
const CARD4_FIRM_LOGO_OBJECT_RE = /^[A-Za-z0-9_-]{1,128}\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(png|jpg)$/;
const CARD4_FIRM_LOGO_FORBIDDEN_RE = /\.\.|%2f|%5c|\\/i;
const CARD4_FIRM_LOGO_CTRL_WS_RE = /[\u0000-\u001f\u007f\s]/;
const CARD4_FIRM_LOGO_MAX_URL = 2048;

function isCard4FirmLogoEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_FIRM_LOGO_UPLOAD_ENABLED === 'true';
  } catch {
    return false;
  }
}

function normalizeCard4HttpsOrigin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || CARD4_FIRM_LOGO_CTRL_WS_RE.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function resolveCard4LogoOrigin(configuredOrigin?: string | null): string | null {
  if (configuredOrigin !== undefined) return normalizeCard4HttpsOrigin(configuredOrigin);
  try {
    const serverOverride = typeof process !== 'undefined' ? process.env.DECKSTER_LOGO_STORAGE_ORIGIN : undefined;
    const publicSupabase = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_SUPABASE_URL : undefined;
    return normalizeCard4HttpsOrigin(serverOverride) ?? normalizeCard4HttpsOrigin(publicSupabase);
  } catch {
    return null;
  }
}

function isAllowedCard4FirmLogoUrl(value: unknown, configuredOrigin?: string | null): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > CARD4_FIRM_LOGO_MAX_URL) return false;
  if (CARD4_FIRM_LOGO_CTRL_WS_RE.test(value) || CARD4_FIRM_LOGO_FORBIDDEN_RE.test(value)) return false;
  if (value.includes('?') || value.includes('#')) return false;
  const expectedOrigin = resolveCard4LogoOrigin(configuredOrigin);
  if (!expectedOrigin) return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    if (parsed.origin !== expectedOrigin || parsed.search !== '' || parsed.hash !== '') return false;
    if (!parsed.pathname.startsWith(CARD4_FIRM_LOGO_PREFIX)) return false;
    const objectPath = parsed.pathname.slice(CARD4_FIRM_LOGO_PREFIX.length);
    if (!CARD4_FIRM_LOGO_OBJECT_RE.test(objectPath)) return false;
    return value === `${expectedOrigin}${CARD4_FIRM_LOGO_PREFIX}${objectPath}`;
  } catch {
    return false;
  }
}
// CARD4-FIRM-LOGO END

export function cleanLogoUrl(value: unknown): string | undefined {
  const cleaned = cleanIdentityValue(value);
  if (!cleaned) return undefined;
  if (isCard4FirmLogoEnabled()) return isAllowedCard4FirmLogoUrl(cleaned) ? cleaned : undefined; // CARD4-FIRM-LOGO
  try {
    const url = new URL(cleaned);
    if (url.protocol !== 'https:') return undefined;
    if (url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/**
 * Today as ISO `YYYY-MM-DD` — the LOCAL calendar date.
 *
 * Built from the local getters rather than `toISOString()` on purpose:
 * `toISOString()` converts to UTC first, which hands back yesterday's or
 * tomorrow's date for anyone west or east of Greenwich for part of the day.
 */
export function formatDeckIdentityDate(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface BuildDeckIdentityInput {
  /** `session.user.name` from NextAuth, or null when signed out / unnamed. */
  sessionName?: string | null;
  /** The optional Builder form; `{}` or undefined when never filled in. */
  form?: DeckIdentityForm | null;
  /** Selected theme Brand Kit (used by 3-state resolution when Card 4 flag is enabled). */ // CARD4-FIRM-LOGO
  brandKit?: BrandKitIdentityInput | null; // CARD4-FIRM-LOGO
  /** Account profile default firm logo URL (used when Card 4 flag is enabled). */ // CARD4-FIRM-LOGO
  profileFirmLogoUrl?: string | null; // CARD4-FIRM-LOGO
  /** Optional explicit storage origin override for tests/validation. */ // CARD4-FIRM-LOGO
  configuredOrigin?: string | null; // CARD4-FIRM-LOGO
  /** Injected for testability; defaults to now. */
  now?: Date;
}

// CARD4-FIRM-LOGO START
export interface ResolveDeckLogoInput {
  form?: DeckIdentityForm | null;
  brandKit?: BrandKitIdentityInput | null;
  profileFirmLogoUrl?: string | null;
  configuredOrigin?: string | null;
}

export type ResolvedDeckLogo =
  | { state: 'clear'; logoUrl: undefined }
  | { state: 'explicit'; logoUrl: string }
  | { state: 'brand_kit'; logoUrl: string }
  | { state: 'profile'; logoUrl: string }
  | { state: 'absent'; logoUrl: undefined };

/**
 * Card 4C 3-state logo resolution before flattening to wire `logo_url`:
 *  1. Explicit per-deck choice (own-storage asset OR explicit clear — clear suppresses BOTH Brand Kit & profile default)
 *  2. Selected theme Brand Kit `logo_url` (validated against own-storage origin)
 *  3. Account profile `firmLogoUrl` default (validated against own-storage origin)
 *  4. Absent -> no `logo_url` emitted, zero placeholder.
 */
export function resolveDeckIdentityLogo(input: ResolveDeckLogoInput = {}): ResolvedDeckLogo {
  const form = input.form || {};
  if (form.logoMode === 'clear') {
    return { state: 'clear', logoUrl: undefined };
  }
  const explicitRaw = cleanIdentityValue(form.logoUrl);
  if (explicitRaw && (form.logoMode === 'explicit' || form.logoMode === undefined)) {
    if (isAllowedCard4FirmLogoUrl(explicitRaw, input.configuredOrigin)) {
      return { state: 'explicit', logoUrl: explicitRaw };
    }
  }
  const kitRaw = cleanIdentityValue(input.brandKit?.logo_url);
  if (kitRaw && isAllowedCard4FirmLogoUrl(kitRaw, input.configuredOrigin)) {
    return { state: 'brand_kit', logoUrl: kitRaw };
  }
  const profileRaw = cleanIdentityValue(input.profileFirmLogoUrl);
  if (profileRaw && isAllowedCard4FirmLogoUrl(profileRaw, input.configuredOrigin)) {
    return { state: 'profile', logoUrl: profileRaw };
  }
  return { state: 'absent', logoUrl: undefined };
}
// CARD4-FIRM-LOGO END

/**
 * Compose the wire object, or `null` when nothing is known.
 *
 * `source` is provenance only: "form" when the user typed anything into the
 * Builder form, otherwise "profile". A date on its own is not "knowing
 * something" — with no presenter and no form fields we send nothing at all,
 * and Director falls back to its identity-absent footer.
 */
export function buildDeckIdentity(input: BuildDeckIdentityInput = {}): DeckIdentity | null {
  const presenter = cleanIdentityValue(input.sessionName);
  const form = input.form || {};
  // CARD4-FIRM-LOGO START
  if (
    isCard4FirmLogoEnabled() &&
    (input.brandKit !== undefined ||
      input.profileFirmLogoUrl !== undefined ||
      form.logoMode !== undefined ||
      input.configuredOrigin !== undefined)
  ) {
    const kitOverride = brandKitIdentityOverride(input.brandKit);
    const company = cleanIdentityValue(kitOverride ? kitOverride.company : form.company);
    const confidentiality = cleanIdentityValue(kitOverride ? kitOverride.confidentiality : form.confidentiality);
    const resolvedLogo = resolveDeckIdentityLogo({
      form,
      brandKit: input.brandKit,
      profileFirmLogoUrl: input.profileFirmLogoUrl,
      configuredOrigin: input.configuredOrigin,
    });
    const hasFormValue = Boolean(
      company ||
        confidentiality ||
        resolvedLogo.state === 'explicit' ||
        resolvedLogo.state === 'clear' ||
        resolvedLogo.state === 'brand_kit'
    );
    const hasProfileValue = Boolean(presenter || resolvedLogo.state === 'profile');
    if (!hasProfileValue && !hasFormValue) return null;
    const logoFields: Pick<DeckIdentity, 'logo_url' | 'logo_source'> =
      resolvedLogo.state === 'clear'
        ? { logo_url: '' }
        : resolvedLogo.state === 'profile' || resolvedLogo.state === 'brand_kit'
          ? { logo_url: resolvedLogo.logoUrl, logo_source: 'profile' }
          : resolvedLogo.state === 'explicit'
            ? { logo_url: resolvedLogo.logoUrl }
            : {};
    return {
      ...(presenter ? { presenter } : {}),
      ...(company ? { company } : {}),
      date: formatDeckIdentityDate(input.now),
      ...(confidentiality ? { confidentiality } : {}),
      ...logoFields,
      source: hasFormValue ? 'form' : 'profile',
    };
  }
  // CARD4-FIRM-LOGO END
  const company = cleanIdentityValue(form.company);
  const confidentiality = cleanIdentityValue(form.confidentiality);
  const logoUrl = cleanLogoUrl(form.logoUrl);

  const hasFormValue = Boolean(company || confidentiality || logoUrl);
  if (!presenter && !hasFormValue) return null;

  return {
    ...(presenter ? { presenter } : {}),
    ...(company ? { company } : {}),
    date: formatDeckIdentityDate(input.now),
    ...(confidentiality ? { confidentiality } : {}),
    ...(logoUrl ? { logo_url: logoUrl } : {}),
    source: hasFormValue ? 'form' : 'profile',
  };
}

/** Normalise an arbitrary parsed blob into the three known form fields. */
export function normalizeDeckIdentityForm(raw: unknown): DeckIdentityForm {
  if (!raw || typeof raw !== 'object') return {};
  const source = raw as Record<string, unknown>;
  const company = cleanIdentityValue(source.company);
  const confidentiality = cleanIdentityValue(source.confidentiality);
  // Keep the raw string here (not cleanLogoUrl) so the form can show back what
  // the user typed; buildDeckIdentity is where a non-https value is dropped.
  const logoUrl = cleanIdentityValue(source.logoUrl);
  // CARD4-FIRM-LOGO START
  if (isCard4FirmLogoEnabled()) {
    if (source.logoMode === 'clear') {
      return {
        ...(company ? { company } : {}),
        ...(confidentiality ? { confidentiality } : {}),
        logoMode: 'clear',
      };
    }
    if (source.logoMode === 'inherit') {
      return {
        ...(company ? { company } : {}),
        ...(confidentiality ? { confidentiality } : {}),
      };
    }
    if (source.logoMode === 'explicit') {
      return {
        ...(company ? { company } : {}),
        ...(confidentiality ? { confidentiality } : {}),
        ...(logoUrl ? { logoUrl, logoMode: 'explicit' as const } : {}),
      };
    }
  }
  // CARD4-FIRM-LOGO END
  return {
    ...(company ? { company } : {}),
    ...(confidentiality ? { confidentiality } : {}),
    ...(logoUrl ? { logoUrl } : {}),
  };
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage ?? null;
  } catch {
    // Private mode / blocked site data throw on *access*, not just on use.
    return null;
  }
}

/** Read the stored form. Never throws; `{}` when absent, unreadable or SSR. */
export function readDeckIdentityForm(): DeckIdentityForm {
  const storage = getLocalStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(DECK_IDENTITY_STORAGE_KEY);
    if (!raw) return {};
    return normalizeDeckIdentityForm(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Persist the form (removing the key entirely when every field is empty) and
 * notify listeners in this tab. Returns the normalised form that was stored.
 */
export function writeDeckIdentityForm(form: DeckIdentityForm | null | undefined): DeckIdentityForm {
  const normalized = normalizeDeckIdentityForm(form);
  const storage = getLocalStorage();
  if (storage) {
    try {
      if (Object.keys(normalized).length === 0) {
        storage.removeItem(DECK_IDENTITY_STORAGE_KEY);
      } else {
        storage.setItem(DECK_IDENTITY_STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch {
      // Storage full or blocked — the in-memory form still drives this session.
    }
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(DECK_IDENTITY_FORM_EVENT));
    }
  } catch {
    // CustomEvent unavailable (non-DOM env) — nothing to notify.
  }
  return normalized;
}

/**
 * `NEXT_PUBLIC_DECK_IDENTITY_ENABLED` — "1" or "true". When off, no
 * `deck_identity` key is ever attached to a frame and no UI is shown.
 * Referenced statically so Next can inline it at build time.
 */
export function isDeckIdentityEnabled(): boolean {
  const raw = process.env.NEXT_PUBLIC_DECK_IDENTITY_ENABLED;
  const value = String(raw ?? '').trim().toLowerCase();
  return value === '1' || value === 'true';
}
// BRAND-KIT-CALLER (NEXT_PUBLIC_STUDIO_BRAND_KIT, BK-C17/C18): the brand kit of the STANDARD saved theme as a deck's identity form. Pure. No kit, or a kit with none of the three identity fields (a fonts-only kit), gives the browser form back as it is
// BRAND-KIT-CALLER (the same object, so flag-off and kit-absent output is byte-identical to today). Otherwise the kit REPLACES the browser copy for all three fields (BK-Q2, whole record: a field the kit left empty stays empty, an old browser value never comes back):
// BRAND-KIT-CALLER kit.logo_url to logoUrl, kit.confidentiality to confidentiality, kit.footer to company (the only free-text slot: DeckIdentity has no footer field and Director composes the footer from identity). `source` stays what buildDeckIdentity says ("form").
// BRAND-KIT-CALLER brandKitIdentityOverride is that replacement on its own (null when the kit supplies none of the three): the Presenter details dialog reads it too, so what it tells the person is what a build sends.
export interface BrandKitIdentityInput { logo_url?: string | null; footer?: string | null; confidentiality?: string | null } // BRAND-KIT-CALLER
export function brandKitIdentityOverride(kit: BrandKitIdentityInput | null | undefined): DeckIdentityForm | null { // BRAND-KIT-CALLER
  const logoUrl = cleanLogoUrl(kit?.logo_url), company = cleanIdentityValue(kit?.footer), confidentiality = cleanIdentityValue(kit?.confidentiality); // BRAND-KIT-CALLER
  if (!logoUrl && !company && !confidentiality) return null; // BRAND-KIT-CALLER
  return { ...(company ? { company } : {}), ...(confidentiality ? { confidentiality } : {}), ...(logoUrl ? { logoUrl } : {}) }; // BRAND-KIT-CALLER
} // BRAND-KIT-CALLER
export function resolveDeckIdentityForm(kit: BrandKitIdentityInput | null | undefined, form: DeckIdentityForm): DeckIdentityForm { return brandKitIdentityOverride(kit) ?? form; } // BRAND-KIT-CALLER
