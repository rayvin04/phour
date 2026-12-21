import type { CSSProperties } from 'react'
import type { Profile } from '@/types/phour'

export interface PixelCoverOption {
  id: string
  name: string
  image: string
}

export interface SolidCoverOption {
  id: string
  name: string
  backgroundColor: string
}

export interface GradientCoverOption {
  id: string
  name: string
  backgroundImage: string
}

export const PIXEL_COVERS: PixelCoverOption[] = [
  { id: 'starlit', name: 'Starlit', image: '/workspace-covers/starlit.svg' },
  { id: 'sunrise', name: 'First light', image: '/workspace-covers/sunrise.svg' },
  { id: 'garden', name: 'Quiet garden', image: '/workspace-covers/garden.svg' },
  { id: 'mountain', name: 'Blue mountain', image: '/workspace-covers/mountain.svg' },
  { id: 'coast', name: 'Tide pool', image: '/workspace-covers/coast.svg' },
  { id: 'library', name: 'Little library', image: '/workspace-covers/library.svg' },
  { id: 'mushroom', name: 'Mushroom grove', image: '/workspace-covers/mushroom.svg' },
  { id: 'arcade', name: 'Night arcade', image: '/workspace-covers/arcade.svg' },
]

export const SOLID_COVERS: SolidCoverOption[] = [
  { id: 'solid-violet', name: 'Violet', backgroundColor: '#7154d8' },
  { id: 'solid-ocean', name: 'Ocean blue', backgroundColor: '#3973a8' },
  { id: 'solid-moss', name: 'Moss green', backgroundColor: '#4e7959' },
  { id: 'solid-terracotta', name: 'Terracotta', backgroundColor: '#a95742' },
  { id: 'solid-rose', name: 'Muted rose', backgroundColor: '#a45174' },
  { id: 'solid-slate', name: 'Blue slate', backgroundColor: '#52627d' },
  { id: 'solid-amber', name: 'Soft amber', backgroundColor: '#967016' },
  { id: 'solid-graphite', name: 'Graphite', backgroundColor: '#4f505a' },
]

export const GRADIENT_COVERS: GradientCoverOption[] = [
  {
    id: 'gradient-lilac',
    name: 'Lilac horizon',
    backgroundImage: 'linear-gradient(125deg, #342a59 0%, #7762bd 52%, #d19ab5 100%)',
  },
  {
    id: 'gradient-peach',
    name: 'Peach sky',
    backgroundImage: 'linear-gradient(125deg, #b56460 0%, #e3a271 48%, #f4d6a2 100%)',
  },
  {
    id: 'gradient-ocean',
    name: 'Ocean fade',
    backgroundImage: 'linear-gradient(125deg, #143f5b 0%, #32819a 54%, #8bc3c1 100%)',
  },
  {
    id: 'gradient-forest',
    name: 'Forest mist',
    backgroundImage: 'linear-gradient(125deg, #203c38 0%, #527b63 54%, #bdd0ac 100%)',
  },
  {
    id: 'gradient-rose',
    name: 'Rose glow',
    backgroundImage: 'linear-gradient(125deg, #522c51 0%, #a25478 52%, #e5a9a7 100%)',
  },
  {
    id: 'gradient-blue-hour',
    name: 'Blue hour',
    backgroundImage: 'linear-gradient(125deg, #17243f 0%, #405d91 55%, #91a8c7 100%)',
  },
  {
    id: 'gradient-citrus',
    name: 'Citrus wash',
    backgroundImage: 'linear-gradient(125deg, #52734b 0%, #a2a94e 50%, #e7cf79 100%)',
  },
  {
    id: 'gradient-lavender',
    name: 'Lavender dusk',
    backgroundImage: 'linear-gradient(125deg, #343052 0%, #746da6 55%, #beb2d3 100%)',
  },
  {
    id: 'gradient-dawn',
    name: 'Dawn',
    backgroundImage: 'linear-gradient(125deg, #6f426d 0%, #c17275 52%, #edbd94 100%)',
  },
  {
    id: 'gradient-monochrome',
    name: 'Soft monochrome',
    backgroundImage: 'linear-gradient(125deg, #353841 0%, #747984 55%, #c4c5c4 100%)',
  },
  {
    id: 'gradient-lagoon',
    name: 'Lagoon',
    backgroundImage: 'linear-gradient(125deg, #175c60 0%, #2c9b91 52%, #9cd2b4 100%)',
  },
  {
    id: 'gradient-copper',
    name: 'Copper dusk',
    backgroundImage: 'linear-gradient(125deg, #553d43 0%, #a66956 54%, #ddb687 100%)',
  },
  {
    id: 'gradient-aurora',
    name: 'Aurora',
    backgroundImage: 'linear-gradient(125deg, #263553 0%, #367b81 52%, #9878b3 100%)',
  },
  {
    id: 'gradient-ice',
    name: 'Icefield',
    backgroundImage: 'linear-gradient(125deg, #37546d 0%, #78a8bc 54%, #d0e0df 100%)',
  },
]

export interface WorkspaceIconOption {
  id: string
  name: string
  asset: string
}

export const WORKSPACE_ICON_PRESETS: WorkspaceIconOption[] = [
  { id: 'moon', name: 'Moon', asset: '/workspace-icons/workspace-moon.png' },
  { id: 'sun', name: 'Sun', asset: '/workspace-icons/workspace-sun.png' },
  { id: 'sparkles', name: 'Sparkles', asset: '/workspace-icons/workspace-sparkles.png' },
  { id: 'leaf', name: 'Leaf', asset: '/workspace-icons/workspace-leaf.png' },
  { id: 'flower', name: 'Flower', asset: '/workspace-icons/workspace-flower.png' },
  { id: 'mountain', name: 'Mountain', asset: '/workspace-icons/workspace-mountain.png' },
  { id: 'wave', name: 'Ocean wave', asset: '/workspace-icons/workspace-wave.png' },
  { id: 'book', name: 'Book', asset: '/workspace-icons/workspace-book.png' },
  { id: 'journal', name: 'Journal', asset: '/workspace-icons/workspace-journal.png' },
  { id: 'pencil', name: 'Pencil', asset: '/workspace-icons/workspace-pencil.png' },
  { id: 'idea', name: 'Lightbulb', asset: '/workspace-icons/workspace-idea.png' },
  { id: 'code', name: 'Code', asset: '/workspace-icons/workspace-code.png' },
  { id: 'globe', name: 'Globe', asset: '/workspace-icons/workspace-globe.png' },
  { id: 'coffee', name: 'Coffee', asset: '/workspace-icons/workspace-coffee.png' },
  { id: 'music', name: 'Music', asset: '/workspace-icons/workspace-music.png' },
  { id: 'camera', name: 'Camera', asset: '/workspace-icons/workspace-camera.png' },
  { id: 'heart', name: 'Heart', asset: '/workspace-icons/workspace-heart.png' },
  { id: 'rocket', name: 'Rocket', asset: '/workspace-icons/workspace-rocket.png' },
  { id: 'compass', name: 'Compass', asset: '/workspace-icons/workspace-compass.png' },
  { id: 'palette', name: 'Palette', asset: '/workspace-icons/workspace-palette.png' },
  { id: 'briefcase', name: 'Briefcase', asset: '/workspace-icons/workspace-briefcase.png' },
  { id: 'butterfly', name: 'Butterfly', asset: '/workspace-icons/workspace-butterfly.png' },
]

export function getWorkspaceIconAsset(iconPreset: string | null | undefined): string | null {
  if (!iconPreset) return null
  return WORKSPACE_ICON_PRESETS.find((i) => i.id === iconPreset)?.asset ?? null
}

export const WORKSPACE_COVER_PRESETS = [
  ...PIXEL_COVERS,
  ...SOLID_COVERS,
  ...GRADIENT_COVERS,
]

export function hasActiveCover(profile: Profile | undefined): boolean {
  if (!profile) return false
  return Boolean(profile.coverImagePath || profile.coverPreset || profile.coverColor)
}

export function getPresetStyle(presetId: string | null | undefined): CSSProperties | undefined {
  if (!presetId) return undefined
  const pixel = PIXEL_COVERS.find((p) => p.id === presetId)
  if (pixel) {
    return {
      backgroundImage: `url("${pixel.image}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      imageRendering: 'pixelated',
    }
  }
  const solid = SOLID_COVERS.find((s) => s.id === presetId)
  if (solid) {
    return {
      backgroundColor: solid.backgroundColor,
      backgroundImage: 'none',
    }
  }
  const grad = GRADIENT_COVERS.find((g) => g.id === presetId)
  if (grad) {
    return {
      backgroundImage: grad.backgroundImage,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  return undefined
}

export function getProfileCoverStyle(
  profile: Profile | undefined,
  customImageDataUrl?: string | null,
): { style: CSSProperties | undefined; hasCustomBg: boolean } {
  if (!profile) return { style: undefined, hasCustomBg: false }

  if (customImageDataUrl) {
    return {
      style: {
        backgroundImage: `url("${customImageDataUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      },
      hasCustomBg: true,
    }
  }

  if (profile.coverPreset) {
    const presetStyle = getPresetStyle(profile.coverPreset)
    if (presetStyle) return { style: presetStyle, hasCustomBg: true }
  }

  if (profile.coverColor && /^#[0-9a-f]{6}$/i.test(profile.coverColor)) {
    return {
      style: {
        backgroundColor: profile.coverColor,
        backgroundImage: 'none',
      },
      hasCustomBg: true,
    }
  }

  return { style: undefined, hasCustomBg: false }
}
