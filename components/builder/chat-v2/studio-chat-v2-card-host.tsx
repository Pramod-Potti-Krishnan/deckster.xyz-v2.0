"use client"

/**
 * PK-2012-L slice B (NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the Builder page's one way in to the v2 cards: the facts component, and the cards' stylesheet.
 * The stylesheet is imported here, not by the cards, so the older tests that load the agent and ask cards in a vm (they accept only .ts/.tsx imports) still load them.
 * Every rule in it is scoped to a data-cv2-* attribute, which only the switch-on cards carry.
 */
import "./studio-chat-v2-cards.css"

export { ChatV2CardFacts } from "./studio-chat-v2-card-facts"
