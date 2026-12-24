import {callCastRevision, isCastCompanion, isLockableSession, isReleasedHumanCompanionId, RELEASED_HUMAN_COMPANIONS} from './studio-companion'
import {isValidStockVoiceId, readStoredCompanionVoice, stockCompanionDefaultVoiceId, writeStoredCompanionVoice, type StockVoiceId} from './studio-voice-presenter-profile'
export type Pace='slow'|'normal'|'brisk'
export type StockPreference={voice:StockVoiceId;pace:Pace}
const KEY='deckster.studio.castPreference.v1'
const pace=(v:unknown):Pace=>v==='slow'||v==='brisk'?v:'normal'
function storage(){try{return window.localStorage}catch{return null}}
function stock(id:string){return !!callCastRevision&&isCastCompanion(id)}
export function preferred(id:string):StockPreference{
  const base=isReleasedHumanCompanionId(id)?RELEASED_HUMAN_COMPANIONS[id].voice:stockCompanionDefaultVoiceId(id)??'ava'
  const fallback={voice:base,pace:'normal' as const}
  if(!stock(id))return fallback
  try{return {voice:readStoredCompanionVoice(storage(),id)??base,pace:pace(storage()?.getItem(KEY+'.'+id))}}catch{return fallback}
}
export function savePreference(id:string,next:StockPreference){
  const store=storage()
  if(!store||!stock(id)||!isValidStockVoiceId(next.voice)||pace(next.pace)!==next.pace)return false
  try{
    const old=store.getItem(KEY+'.'+id)
    store.setItem(KEY+'.'+id,next.pace)
    if(writeStoredCompanionVoice(store,id,next.voice))return true
    if(old===null)store.removeItem(KEY+'.'+id)
    else store.setItem(KEY+'.'+id,old)
  }catch{}
  return false
}
// Resolve only after F10 has locked. Ignore local overrides for an already open conversation.
export function pinPreference(chat:string|null,id:string):StockPreference|undefined{
  if(!stock(id)||!isLockableSession(chat))return
  const current=preferred(id)
  try{
    const store=storage(), list=JSON.parse(store?.getItem(KEY)??'[]')
    const rows=Array.isArray(list)?list.filter(r=>Array.isArray(r)&&r.length===4&&isLockableSession(r[0])&&stock(r[1])&&isValidStockVoiceId(r[2])&&pace(r[3])===r[3]):[]
    const found=rows.find(r=>r[0]===chat&&r[1]===id)
    if(found)return {voice:found[2],pace:found[3]}
    store?.setItem(KEY,JSON.stringify([[chat,id,current.voice,current.pace],...rows.slice(0,199)]))
  }catch{}
  return current
}
