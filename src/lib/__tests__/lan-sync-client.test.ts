import { describe, expect, it } from 'vitest'
import { parseLanPairingUri } from '../../../mobile/src/lib/sync'

describe('Phour Mobile Zero-Cloud Wi-Fi LAN Sync URI parser', () => {
  it('parses a standard phour-lan://pair URI with encoded URL and 6-digit PIN', () => {
    const parsed = parseLanPairingUri(
      'phour-lan://pair?url=http%3A%2F%2F192.168.1.42%3A47892&pin=839201',
    )
    expect(parsed).toEqual({
      url: 'http://192.168.1.42:47892',
      pin: '839201',
    })
  })

  it('parses a direct http URL with optional query PIN and strips trailing slash', () => {
    const parsed = parseLanPairingUri('http://192.168.0.15:47892/?pin=112233')
    expect(parsed).toEqual({
      url: 'http://192.168.0.15:47892',
      pin: '112233',
    })
  })

  it('returns null for empty or invalid strings', () => {
    expect(parseLanPairingUri('')).toBeNull()
    expect(parseLanPairingUri('not-a-uri')).toBeNull()
    expect(parseLanPairingUri('phour-lan://pair?pin=123456')).toBeNull()
  })
})
