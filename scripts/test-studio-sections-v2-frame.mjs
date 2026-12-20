// Source-reading checks for the revised-sections frame: the four switches exist, default off, and the frame has the pieces sections import.
import fs from "node:fs"
const ok = (c, m) => { if (!c) { console.error("FAIL " + m); process.exit(1) } }
const sw = fs.readFileSync("lib/studio-sections-v2.ts", "utf8")
for (const n of ["THEMES", "INTELLIGENCE", "TEMPLATES", "KNOWLEDGE"]) ok(sw.includes(`process.env.NEXT_PUBLIC_STUDIO_SV2_${n} === 'true'`), "switch " + n)
ok(sw.includes("NEXT_PUBLIC_STUDIO_V4_SHELL"), "shell gate")
const p = fs.readFileSync("components/studio-sections-v2/frame/primitives.tsx", "utf8")
for (const n of ["Sv2Page", "Sv2Segmented", "Sv2Tabs", "Sv2Dialog", "useSv2Toast", "Sv2ComingSoon"]) ok(p.includes("export function " + n), n)
const css = fs.readFileSync("components/studio-sections-v2/frame/sv2-frame.css", "utf8")
for (const t of ["--te:", "--pu:", ".sv2.sv2-dk"]) ok(css.includes(t), "css " + t)
console.log("studio sections v2 frame: ok")
