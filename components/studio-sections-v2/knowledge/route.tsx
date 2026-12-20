"use client"
// The page's door when NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE is on. Keeps the account boundary and plan gate of the old page:
// the same entitlement rule (lib/kg-entitlement.ts, Pro and above), the same session and subscription hooks, the same /pricing and /builder links.
// It does not touch the knowledge graph, so the graph's own consent and pause steps no longer stand in front of this page.
import Link from "next/link"
import { useSession } from "next-auth/react"
import { Sv2Page } from "../frame/primitives"
import { useSubscription } from "@/hooks/use-subscription"
import { isKgEntitled } from "@/lib/kg-entitlement"
import { Ic } from "./icons"
import { Sv2KnowledgeScreen } from "./screen"
import "./knowledge.css"

export function Sv2KnowledgeRoute() {
  const { data: session } = useSession()
  const { subscription, isLoading, accountKey } = useSubscription()
  if (isLoading) return <Sv2Page section="knowledge"><div className="mid lock" role="status"><span className="ico"><Ic n="brain" z={24} /></span><h3>Opening Knowledge</h3><p className="mu">Checking your access.</p></div></Sv2Page>
  if (!isKgEntitled(session?.user?.tier, subscription)) return <Sv2Page section="knowledge"><div className="mid lock">
    <span className="ico"><Ic n="lock" z={24} /></span><h3>Knowledge</h3>
    <p className="mu">Knowledge is available on Pro plans and above. Connect the places where your documents live, and each deck searches them where they are.</p>
    <div className="acts2" style={{ justifyContent: "center", marginTop: 8 }}>
      <Link className="b p" href="/pricing">View Pro plans</Link><Link className="b" href="/builder">Back to Studio</Link></div></div></Sv2Page>
  // The account is a React boundary: a different user remounts the screen, so nothing from the last account can show.
  return <Sv2KnowledgeScreen key={accountKey} />
}
