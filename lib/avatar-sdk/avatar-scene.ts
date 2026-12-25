import type { StockManifest, DrawPlan, MouthMaskMap } from './geometry'

export type ScenePack = { id: string; root: string; tier: 'motion' | 'face' }
type Support = 'branch' | 'wide-branch' | 'ledge' | 'floor'
type Foot = readonly [left: number, right: number, bottom: number]
type Bounds = readonly [left: number, top: number, right: number, bottom: number]

// Native x coordinates of the protected center and the outer y limit of the gesture.
// Only the sides change height. A side kept inside [left, right] stays at the center seam.
type SilhouetteEdge = readonly [left: number, right: number, outerY: number]

export interface SceneRig {
  support: Support
  rest: string
  feet: readonly [Foot, Foot]
  eyes: number
  /** Edges of the moving torso band. The speaking head and planted feet use rest pixels. */
  shoulders: number
  hips: number
  raisedTips?: SilhouetteEdge
  foldedTips?: SilhouetteEdge
  present: readonly string[]
  welcome: readonly string[]
  motion: Bounds
  face: Bounds
  faceEyes: number
  faceCenter: number
  faceChin: number
  hash: string
}

export const SCENE_REVISION = '65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'

// Native coordinates in the retained preseal. Foot segments include toes, not tail tips.
// The eye marks use the independently cropped native Face camera. Recheck all marks after changing a crop.
export const sceneRigs: Readonly<Record<string, SceneRig>> = {

  bob: {
    support: 'branch', rest: 'neutral', feet: [[244, 345, 702], [407, 512, 704]],
    eyes: 195, shoulders: 278, hips: 584, present: ['wing_right_1', 'wing_right_2', 'wing_right_3', 'present_1', 'present_2', 'present_3', 'present_4'], welcome: ['welcome_1', 'welcome_2', 'welcome_3', 'welcome_4'],
    foldedTips: [300, 465, 633],
    motion: [50, 96, 690, 706], face: [0, 91, 607, 627], faceEyes: 250, faceCenter: 285, faceChin: 406,
    hash: '2acbbb4c5cf7322359988f555734959992e26c0c0f55373a08acd0ed147c1a45',
  },
  sage: {
    support: 'branch', rest: 'neutral', feet: [[268, 354, 703], [438, 525, 703]],
    eyes: 240, shoulders: 335, hips: 591, present: ['present_1', 'present_2', 'present_3', 'present_4'], welcome: ['welcome_1', 'welcome_2', 'welcome_3', 'welcome_4'],
    raisedTips: [207, 561, 247], foldedTips: [304, 464, 656],
    motion: [72, 92, 689, 705], face: [33, 147, 722, 727], faceEyes: 380, faceCenter: 357, faceChin: 537,
    hash: 'c33df31df1cc760bbc6b71d2527963f56f05b325fac74b204969eef21b66b15c',
  },
  ember: {
    support: 'wide-branch', rest: 'neutral', feet: [[278, 363, 691], [392, 503, 702]],
    eyes: 255, shoulders: 334, hips: 580, present: ['present_1', 'present_2', 'present_3'], welcome: ['welcome_1', 'welcome_2', 'welcome_3'],
    // Only open below the left wing. The other side carries the long resting tail.
    raisedTips: [257, 527, 281], foldedTips: [324, 768, 644],
    motion: [143, 134, 733, 705], face: [243, 203, 762, 827], faceEyes: 398, faceCenter: 408, faceChin: 538,
    hash: '53e7a04fd0f84f4a78d639d9fd383c2de317bf5e4d9924e2e6f96404cf505cce',
  },
  rook: {
    support: 'branch', rest: 'neutral', feet: [[239, 365, 704], [392, 518, 704]],
    eyes: 199, shoulders: 295, hips: 587, present: ['present_1', 'present_2'], welcome: ['welcome_1', 'welcome_2'],
    raisedTips: [262, 512, 249], foldedTips: [303, 469, 632],
    motion: [99, 94, 720, 705], face: [28, 116, 612, 652], faceEyes: 282, faceCenter: 307, faceChin: 426,
    hash: '46835a0f62901c7792b7aa332ccd8fe519614a7a0d232ad6c06131cd66fdc906',
  },
  penny: {
    support: 'ledge', rest: 'neutral', feet: [[282, 385, 700], [417, 506, 703]],
    eyes: 175, shoulders: 272, hips: 527, present: ['emphasis_02'], welcome: ['invite_mid'],
    motion: [236, 96, 573, 705], face: [263, 115, 715, 714], faceEyes: 243, faceCenter: 334, faceChin: 418,
    hash: '4a5e70790a70b9d492fdb6ffb8c1526aee57e850aa4b945257cc0be5c7201c84',
  },
  vera: {
    support: 'branch', rest: 'neutral', feet: [[252, 374, 704], [397, 519, 704]],
    eyes: 190, shoulders: 276, hips: 582, present: ['present_1', 'present_2'], welcome: ['welcome_1', 'welcome_2'],
    raisedTips: [280, 488, 240], foldedTips: [320, 449, 618],
    motion: [81, 96, 689, 706], face: [68, 115, 590, 652], faceEyes: 267, faceCenter: 321, faceChin: 391,
    hash: 'aca2ec201398fa1a10dbd986bf3281ce4227930d2983e12af1140606573b79a7',
  },
  juno: {
    support: 'branch', rest: 'neutral', feet: [[230, 370, 705], [401, 541, 705]],
    eyes: 233, shoulders: 316, hips: 582, present: ['present_1', 'present_2', 'present_3'], welcome: ['welcome_1', 'welcome_2', 'welcome_3'],
    raisedTips: [232, 536, 265], foldedTips: [276, 491, 626],
    motion: [37, 91, 726, 706], face: [9, 90, 749, 689], faceEyes: 312, faceCenter: 357, faceChin: 461,
    hash: '1b5e0b1bf355eb3b265d3db1bcd793be67d3357a75855dcf2495282e076d93df',
  },
  felix: {
    support: 'floor', rest: 'hold_calm', feet: [[257, 350, 705], [416, 508, 705]],
    eyes: 292, shoulders: 372, hips: 560, present: ['invite_hold'], welcome: ['welcome_1', 'welcome_2'],
    raisedTips: [282, 496, 336],
    motion: [189, 134, 604, 705], face: [37, 21, 597, 487], faceEyes: 278, faceCenter: 306, faceChin: 427,
    hash: '168a15475d717d7c2751cd70c51dc52f20f0ac484cc9bcc66579e64ec4e0e406',
  },
  tao: {
    support: 'floor', rest: 'neutral', feet: [[263, 370, 705], [399, 506, 705]],
    eyes: 263, shoulders: 366, hips: 554, present: ['welcome_1', 'invite_hold'], welcome: ['welcome_1', 'welcome_2'],
    raisedTips: [284, 483, 347],
    motion: [198, 133, 575, 705], face: [89, 40, 565, 501], faceEyes: 248, faceCenter: 329, faceChin: 414,
    hash: '213d7aa073c4544119a71f7fe05d4a9bf6c1034e59dd2ea5227881317d69cf5c',
  },
  ollie: {
    support: 'floor', rest: 'neutral', feet: [[252, 359, 705], [400, 509, 704]],
    eyes: 243, shoulders: 355, hips: 555, present: ['welcome_1', 'invite_hold'], welcome: ['welcome_1', 'welcome_2'],
    raisedTips: [256, 509, 331],
    motion: [164, 132, 599, 705], face: [77, 40, 578, 501], faceEyes: 216, faceCenter: 327, faceChin: 373,
    hash: '33f9adbdcf698ee76ffccc1c1e5ee9d95958c047f8225ad96912a91d705d504e',
  },
  clover: {
    support: 'floor', rest: 'neutral', feet: [[279, 366, 705], [391, 478, 705]],
    eyes: 234, shoulders: 332, hips: 560, present: ['welcome_1', 'invite_hold'], welcome: ['welcome_1', 'welcome_2'],
    motion: [196, 132, 570, 705], face: [46, 34, 592, 551], faceEyes: 194, faceCenter: 325, faceChin: 349,
    hash: '93b8b6d0c7547f037d168abc448078c2f14845143341154340917ac1c88f7b80',
  },
  ziggy: {
    support: 'floor', rest: 'neutral', feet: [[253, 360, 705], [403, 512, 705]],
    eyes: 288, shoulders: 399, hips: 570, present: ['welcome_1', 'invite_hold'], welcome: ['welcome_1', 'welcome_2'],
    raisedTips: [240, 528, 350],
    motion: [142, 130, 617, 705], face: [42, 37, 659, 530], faceEyes: 286, faceCenter: 357, faceChin: 455,
    hash: '5d3ff6515be8734647fbd19889b66c97c032d88089ef1077a8613abd743ccd52',
  },
}

/** Fail closed if a later crop, registration or stock revision needs new contact marks. */
export function checkedScene(id: string, revision: string, tier: ScenePack['tier'],
  manifest: StockManifest, mask?: MouthMaskMap) {
  const rig = Object.prototype.hasOwnProperty.call(sceneRigs, id) ? sceneRigs[id] : undefined
  if (!rig || revision !== SCENE_REVISION || manifest.bird !== id || !mask ||
      (tier !== 'motion' && tier !== 'face') || manifest.variant !== (tier === 'face' ? 'face' : undefined)) {
    throw new Error('Presenter scene mismatch.')
  }
  const { width, height } = manifest.size
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width <= 0 || height <= 0 || width > 4096 || height > 4096) throw new Error('Invalid scene size.')
  const frontal = (key: string) => {
    const aperture = mask[key]
    return aperture?.angle === 'neutral' &&
      [aperture.cx, aperture.cy, aperture.rx, aperture.ry, aperture.rotation].every(Number.isFinite) &&
      aperture.rx > 0 && aperture.ry > 0
  }
  const rest = tier === 'face' ? manifest.neutral : rig.rest
  const frame = manifest.frames[rest]
  if (!frame || (tier === 'motion' && frame.sourceHash !== rig.hash) || !frontal(rest)) {
    throw new Error('Rest pose unavailable.')
  }
  const talk = manifest.clips[manifest.talking.neutral]?.frames.slice(0, 8)
  if (talk?.length !== 8 || talk.some(key => !manifest.frames[key] || !frontal(key))) {
    throw new Error('Speech reference unavailable.')
  }
  const registered = (frames: readonly string[]) => tier === 'motion' &&
    frames.every(key => manifest.frames[key] && frontal(key)) ? frames : []
  const present = registered(rig.present)
  const welcome = registered(rig.welcome)
  const ids = [...new Set([rest, ...talk, ...present, ...welcome])]
  return { rig, rest, talk, present, welcome, ids, tier, mask }
}

export type CheckedScene = ReturnType<typeof checkedScene>

export interface Camera {
  plan: DrawPlan
  center: number
  stageHeight: number
  supportY: number
}

/** One camera for the complete clip union. Center on the feet unless that would clip a wing or tail. */
export function sceneCamera(
  rig: SceneRig, tier: ScenePack['tier'], width: number, height: number,
  size: { width: number; height: number }, offset = 0, sheet = false,
): Camera {
  const close = tier === 'face'
  const stageHeight = sheet ? Math.round(height * .69) : height
  const [left, top, right, bottom] = rig[tier]
  const [a, b] = rig.feet
  const contact = Math.max(a[2], b[2])
  const center = width * (.5 + Math.max(-.2, Math.min(.2, offset)))
  // Quantize the floor and the resting bitmap together. Otherwise a subpixel
  // floor line can leave a complete empty row plus another fractional row.
  const supportY = rig.support === 'floor' ? Math.floor(stageHeight * .84) : stageHeight * .84
  const available = 1.8 * Math.min(center, width - center)
  // The cropped body must exit through the lower edge even on a narrow portrait stage.
  const k = close ? Math.min(available / (right - left), stageHeight * .87 / (rig.faceChin - top), stageHeight * 1.15 / (size.height - top))
    : Math.min(available / (right - left), stageHeight * .77 / (contact - top),
      stageHeight * .119 / Math.max(1, bottom - contact))
  const focus = close ? rig.faceCenter : (a[0] + b[1]) / 2
  const ox = close ? center - focus*k
    : Math.max(.05 * width - left*k, Math.min(.95 * width - right*k, center - focus*k))
  // A Face shot ends at the stage edge. Reserve one source row of overscan
  // so the cropped chest still crosses that edge at fractional scales.
  const oy = close ? Math.max(stageHeight * .07 - top*k, stageHeight - (size.height-1)*k) : supportY - contact*k
  const plan = { k, ox, oy, src: { sx: 0, sy: 0, sw: size.width, sh: size.height },
    dst: { x: ox, y: oy, w: size.width * k, h: size.height * k } }
  return { plan, center, stageHeight, supportY }
}

/** Native layered heads have an independent crop. Never crop an already cropped Face as a seated body. */
export function faceCamera(size: { width: number; height: number }, width: number, height: number, offset = 0): DrawPlan {
  const k = height / size.height
  const ox = width * (.5 + Math.max(-.2, Math.min(.2, offset))) - size.width * k / 2
  return {
    k, ox, oy: 0,
    src: { sx: 0, sy: 0, sw: size.width, sh: size.height },
    dst: { x: ox, y: 0, w: size.width * k, h: height },
  }
}

/** Static room furniture. Each shadow is projected at its marked toe or paw, independently of the tail. */
export function paintSupport(ctx: CanvasRenderingContext2D, camera: Camera, rig: SceneRig, dark: boolean) {
  const { plan: { k, ox, oy }, supportY: y } = camera
  const { width, height } = ctx.canvas
  const [a, b] = rig.feet
  const center = ox + k * (a[0] + b[1]) / 2
  ctx.save()
  if (rig.support === 'floor') {
    const floor = ctx.createLinearGradient(0, y - 75*k, 0, height)
    floor.addColorStop(0, 'transparent')
    floor.addColorStop(.19, dark ? '#343749' : '#decdbb')
    floor.addColorStop(1, dark ? '#272a37' : '#f2e6d8')
    ctx.fillStyle = floor
    ctx.fillRect(0, y - 75*k, width, height - y + 75*k)
  } else {
    const ledge = rig.support === 'ledge'
    const thick = (rig.support === 'wide-branch' ? 66 : ledge ? 48 : 43) * k
    const top = ledge ? y - 5*k : y - 8*k
    const shade = ctx.createLinearGradient(0, top, 0, top + thick)
    shade.addColorStop(0, dark ? '#946d52' : '#c99268')
    shade.addColorStop(.24, dark ? '#79513e' : '#ab714e')
    shade.addColorStop(.76, dark ? '#573c35' : '#815238')
    shade.addColorStop(1, dark ? '#3d2c29' : '#6a412f')
    ctx.fillStyle = shade
    ctx.beginPath()
    if (ledge) {
      ctx.rect(0, top, width, thick)
    } else {
      const start = Math.max(0, ox + k * (a[0] - 34))
      const end = Math.min(width, ox + k * (b[1] + 40))
      ctx.moveTo(0, top + thick*.35)
      ctx.quadraticCurveTo(start*.7, top, start, top)
      ctx.lineTo(end, top)
      ctx.quadraticCurveTo(end + (width-end)*.5, top, width, top + thick*.24)
      ctx.lineTo(width, top + thick*1.08)
      ctx.bezierCurveTo(end, top + thick*.85, start, top + thick*.9, 0, top + thick*1.48)
      ctx.closePath()
    }
    ctx.fill()
  }
  ctx.translate(center, y)
  ctx.scale(k, k)
  function shadow(x: number, base: number, radius: number, height: number, strength: number) {
    ctx.save()
    ctx.translate(x, base)
    ctx.scale(radius, height)
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    fade.addColorStop(0, 'rgba(36,20,18,' + strength + ')')
    fade.addColorStop(1, 'rgba(36,20,18,0)')
    ctx.fillStyle = fade
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  shadow(0, 1, (b[1]-a[0])*.86, rig.support === 'floor' ? 33 : 18, .23)
  for (const [left, right, bottom] of rig.feet) {
    const dy = oy + bottom*k - y
    shadow((left + right)/2 - (center - ox)/k, dy/k - 3, (right-left)*.72, 12, .56)
  }
  ctx.restore()
}
