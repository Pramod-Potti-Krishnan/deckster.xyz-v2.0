// The ten themes Deckster ships: names, descriptions, colours and title fonts, from the approved design (sections-v2/themes/themes-data.js),
// which read them from Theme Builder uat 473d8ec on 16 Dec 2026. Their slides are drawn here from these values (no endpoint draws a slide today).
export interface Sv2Palette {
  bg: string; sf: string; bd: string; ink: string; mu: string
  hb: string; hi: string; hs: string
  pr: string; ac: string; sc: string
  ch: string[]
}
export interface Sv2Theme {
  id: string
  name: string
  desc: string
  /** Dark slides only. */
  dk: boolean
  /** Cover font, heading font, text font. */
  df: string; hf: string; bf: string
  p: Sv2Palette
  /** A theme of the person's own (a saved theme), made from the shipped theme `from`. */
  own?: boolean
  from?: string
  /** Logo image link, footer line and notice, as the brand details hold them. */
  logo?: string
  foot?: string
  conf?: string
  /** How many chart colours were left out because they looked too much like another. */
  drop?: number
  /** The id of the saved theme this was read from (own themes). */
  savedId?: string
}

export const SHIP: Sv2Theme[] = [
  {id:'corporate_light',name:'Corporate Light',desc:'Light slides with navy headings and a red accent. Clean and businesslike.',dk:false,df:'Inter',hf:'Inter',bf:'Inter',p:{bg:'#F1F4F9',sf:'#FFFFFF',bd:'#B9C6E3',ink:'#16203A',mu:'#8791A3',hb:'#121B32',hi:'#F1F4F9',hs:'#B9C6E3',pr:'#16203A',ac:'#D62A3C',sc:'#5C80C4',ch:['#16203A','#5C80C4','#D62A3C','#E8A013','#1FA05A','#B9C6E3']}},
  {id:'minimal',name:'Minimal',desc:'White slides with black text and one red accent. Quiet and uncluttered.',dk:false,df:'Inter',hf:'Inter',bf:'Inter',p:{bg:'#FFFFFF',sf:'#F2F2F2',bd:'#9E9E9E',ink:'#111111',mu:'#8C8C8C',hb:'#111111',hi:'#FFFFFF',hs:'#F2F2F2',pr:'#E3241D',ac:'#E3241D',sc:'#111111',ch:['#111111','#E3241D','#9E9E9E','#F5C9C5']}},
  {id:'executive',name:'Executive',desc:'White slides with deep green and black. Formal and polished.',dk:false,df:'Playfair Display',hf:'Inter',bf:'Inter',p:{bg:'#FFFFFF',sf:'#F4F5F3',bd:'#B9BEBA',ink:'#161816',mu:'#8D938F',hb:'#1D5B3C',hi:'#FFFFFF',hs:'#DFEAE2',pr:'#1D5B3C',ac:'#1D5B3C',sc:'#16181B',ch:['#1D5B3C','#16181B','#B9BEBA','#DFEAE2']}},
  {id:'vibrant',name:'Vibrant',desc:'Warm cream slides with red, gold and navy. Friendly and energetic.',dk:false,df:'Lora',hf:'Inter',bf:'Inter',p:{bg:'#F2EFE5',sf:'#F2EFE5',bd:'#F5DCE2',ink:'#2B2E3D',mu:'#5F626E',hb:'#232842',hi:'#F2EFE5',hs:'#D9A648',pr:'#C0392B',ac:'#C0392B',sc:'#D9A648',ch:['#2A2F45','#6B8391','#C0392B','#4E6B54','#E9B7C4','#D9A253']}},
  {id:'pastel',name:'Pastel',desc:'Soft ivory slides with forest green and terracotta. Calm and gentle.',dk:false,df:'Playfair Display',hf:'Inter',bf:'Inter',p:{bg:'#F1EEE5',sf:'#EAE2D0',bd:'#A9BC8B',ink:'#26291C',mu:'#63803E',hb:'#2E3B20',hi:'#F1EEE5',hs:'#EAE2D0',pr:'#2E3B20',ac:'#C06A38',sc:'#63803E',ch:['#2C3A1D','#6B8A42','#A9BC8B','#D9A05B','#C06A38']}},
  {id:'concrete_acid',name:'Concrete Acid',desc:'Concrete-grey slides with black text and one bright lime highlight. Bold and modern.',dk:false,df:'Inter',hf:'Inter',bf:'Inter',p:{bg:'#E6E4DE',sf:'#D4D1C9',bd:'#9C9992',ink:'#0F0F0D',mu:'#6E6B64',hb:'#0F0F0D',hi:'#E6E4DE',hs:'#D6F221',pr:'#0F0F0D',ac:'#D6F221',sc:'#55534E',ch:['#0F0F0D','#55534E','#9C9992','#CFCCC4','#D6F221']}},
  {id:'espresso_editorial',name:'Espresso Editorial',desc:'Warm ivory pages with brown text and caramel touches. Reads like a printed magazine.',dk:false,df:'Playfair Display',hf:'Inter',bf:'Inter',p:{bg:'#F4F0E7',sf:'#FBF8F1',bd:'#CBBFA8',ink:'#211F1A',mu:'#8A857B',hb:'#291D14',hi:'#F4F0E7',hs:'#C08A4E',pr:'#A9682F',ac:'#A9682F',sc:'#6E4423',ch:['#6E4423','#A9682F','#C08A4E','#CBBFA8','#5C6844']}},
  {id:'corporate_dark',name:'Corporate Dark',desc:'Dark slides with bright cyan highlights. Sharp and modern.',dk:true,df:'Inter',hf:'Inter',bf:'Inter',p:{bg:'#0A0C12',sf:'#12161F',bd:'#3A4154',ink:'#FFFFFF',mu:'#8A93A6',hb:'#0E2A31',hi:'#FFFFFF',hs:'#8A93A6',pr:'#00E0FF',ac:'#00E0FF',sc:'#2E8F9E',ch:['#00E0FF','#FFFFFF','#2E8F9E','#3A4154']}},
  {id:'gilded_noir',name:'Gilded Noir',desc:'Near-black slides with thin gold lines and gold text. Dramatic and luxurious.',dk:true,df:'Playfair Display',hf:'Inter',bf:'Inter',p:{bg:'#0F0D09',sf:'#17140F',bd:'#C9A227',ink:'#F3EDE0',mu:'#8F8B82',hb:'#17140F',hi:'#F3EDE0',hs:'#EFD9A0',pr:'#C9A227',ac:'#C9A227',sc:'#8A6F2E',ch:['#C9A227','#EFE3C0','#8A6F2E','#3E9C87','#D4715B']}},
  {id:'mission_amber',name:'Mission Amber',desc:'Warm dark slides with orange highlights. Bold and warm.',dk:true,df:'Playfair Display',hf:'Inter',bf:'Inter',p:{bg:'#171008',sf:'#241A12',bd:'#7A2D12',ink:'#F2E7D2',mu:'#A64416',hb:'#241A12',hi:'#F2E8D8',hs:'#F2B441',pr:'#E8622C',ac:'#E8622C',sc:'#F2B441',ch:['#7A2D12','#A64416','#C65A1E','#E8622C','#F08A34','#F2B441']}},
]
