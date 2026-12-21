import type { CSSProperties } from 'react'

export const PIXEL_COVERS = [
  { id: 'starlit', name: 'Starlit', image: '/workspace-covers/starlit.svg' },
  { id: 'sunrise', name: 'First light', image: '/workspace-covers/sunrise.svg' },
  { id: 'garden', name: 'Quiet garden', image: '/workspace-covers/garden.svg' },
  { id: 'mountain', name: 'Blue mountain', image: '/workspace-covers/mountain.svg' },
  { id: 'coast', name: 'Tide pool', image: '/workspace-covers/coast.svg' },
  { id: 'library', name: 'Little library', image: '/workspace-covers/library.svg' },
  { id: 'mushroom', name: 'Mushroom grove', image: '/workspace-covers/mushroom.svg' },
  { id: 'arcade', name: 'Night arcade', image: '/workspace-covers/arcade.svg' },
] as const

export const GRADIENT_COVERS = [
  { id: 'gradient-lilac', name: 'Lilac horizon', bg: 'linear-gradient(125deg, #342a59 0%, #7762bd 52%, #d19ab5 100%)' },
  { id: 'gradient-ocean', name: 'Ocean fade', bg: 'linear-gradient(125deg, #143f5b 0%, #32819a 54%, #8bc3c1 100%)' },
  { id: 'gradient-forest', name: 'Forest mist', bg: 'linear-gradient(125deg, #203c38 0%, #527b63 54%, #bdd0ac 100%)' },
  { id: 'gradient-dawn', name: 'Dawn', bg: 'linear-gradient(125deg, #6f426d 0%, #c17275 52%, #edbd94 100%)' },
  { id: 'gradient-aurora', name: 'Aurora', bg: 'linear-gradient(125deg, #263553 0%, #367b81 52%, #9878b3 100%)' },
  { id: 'gradient-blue-hour', name: 'Blue hour', bg: 'linear-gradient(125deg, #17243f 0%, #405d91 55%, #91a8c7 100%)' },
] as const

export const WORKSPACE_ICONS = [
  { id: 'moon', name: 'Moon', asset: '/workspace-icons/workspace-moon.png' },
  { id: 'sun', name: 'Sun', asset: '/workspace-icons/workspace-sun.png' },
  { id: 'sparkles', name: 'Sparkles', asset: '/workspace-icons/workspace-sparkles.png' },
  { id: 'leaf', name: 'Leaf', asset: '/workspace-icons/workspace-leaf.png' },
  { id: 'coffee', name: 'Coffee', asset: '/workspace-icons/workspace-coffee.png' },
  { id: 'rocket', name: 'Rocket', asset: '/workspace-icons/workspace-rocket.png' },
  { id: 'code', name: 'Code', asset: '/workspace-icons/workspace-code.png' },
  { id: 'book', name: 'Book', asset: '/workspace-icons/workspace-book.png' },
  { id: 'music', name: 'Music', asset: '/workspace-icons/workspace-music.png' },
  { id: 'mountain', name: 'Mountain', asset: '/workspace-icons/workspace-mountain.png' },
  { id: 'palette', name: 'Palette', asset: '/workspace-icons/workspace-palette.png' },
  { id: 'heart', name: 'Heart', asset: '/workspace-icons/workspace-heart.png' },
] as const

export function getCoverStyle(presetId: string | null | undefined): { style?: CSSProperties; hasCover: boolean } {
  if (!presetId) return { hasCover: false }
  const px = PIXEL_COVERS.find((c) => c.id === presetId)
  if (px) {
    return {
      style: {
        backgroundImage: `url("${px.image}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        imageRendering: 'pixelated',
      },
      hasCover: true,
    }
  }
  const gr = GRADIENT_COVERS.find((g) => g.id === presetId)
  if (gr) {
    return {
      style: { backgroundImage: gr.bg, backgroundSize: 'cover', backgroundPosition: 'center' },
      hasCover: true,
    }
  }
  return { hasCover: false }
}

export function getIconAsset(id: string | null | undefined): string | null {
  if (!id) return null
  return WORKSPACE_ICONS.find((i) => i.id === id)?.asset ?? null
}
