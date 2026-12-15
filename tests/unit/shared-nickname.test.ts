import { describe, expect, it } from 'vitest'
import { MAX_GUESTS, MAX_TRACKS } from '../../shared/constants.ts'
import {
  NICKNAME_ISSUES,
  isNicknameIssue,
  nicknameIssue,
  normalizeNickname,
} from '../../shared/nickname.ts'
import { SubmissionSchema } from '../../shared/schemas.ts'

describe('normalizeNickname (RG-PSE-02)', () => {
  it('retire les espaces aux bords, réduit les espaces multiples, compose en NFC', () => {
    expect(normalizeNickname('  Ultra    Yop  ')).toBe('Ultra Yop')
    expect(normalizeNickname('Blé')).toBe('Blé')
  })

  it("remplace l'apostrophe typographique des téléphones par l'apostrophe droite", () => {
    expect(normalizeNickname('N’Cho')).toBe("N'Cho")
  })
})

describe('nicknameIssue (RG-PSE-02, 03 et 07)', () => {
  it.each([
    ['', 'required'],
    ['   ', 'required'],
    ['A', 'too_short'],
    ['A'.repeat(25), 'too_long'],
    ['Bintou@Yop', 'charset'],
    ['Ultra#225', 'charset'],
    ['___', 'no_alnum'],
    ['0707 07 07 07', 'phone'],
    ['Ultra07070707', 'phone'],
    // Conséquence assumée de la règle : 8 chiffres, même en date, ressemblent à un numéro.
    ['Ultra 2026-12-26', 'phone'],
    ['www.ultra', 'link'],
    ['https_ultra', 'link'],
    ['ultra.ci', 'link'],
    ['Ultra.COM', 'link'],
    ['bintou.gmail', 'email'],
    ['Yahoo_Fan', 'email'],
  ] as const)('« %s » → %s', (value, issue) => {
    expect(nicknameIssue(value)).toBe(issue)
  })

  it('compte les caractères et non les octets : 24 lettres accentuées passent', () => {
    expect(nicknameIssue('é'.repeat(24))).toBeNull()
    expect(nicknameIssue('é'.repeat(25))).toBe('too_long')
  })

  it('mesure la longueur après nettoyage', () => {
    expect(nicknameIssue(`  ${'a'.repeat(24)}  `)).toBeNull()
  })

  // Garde-fou contre les faux positifs (docs/moderation/termes-interdits.md §5) : les termes
  // interdits sont vérifiés par la base, mais aucune règle de format ne doit bloquer ces pseudos.
  it.each([
    'Confiance',
    'Technique',
    'Unique',
    'Député',
    'Conakry',
    'Scunthorpe',
    'Team Himra',
    'Nazir',
    'Constance',
    'Bitey',
    'Culture225',
    'ULTRA_225',
    'Badminton_Fan',
    'Jihad',
    'Mister K',
    'XXXTentacion_fan',
    "N'CHO",
    'Bintou_Yop',
    'Kouassi.Jr',
    'Ultra 26-12',
  ])('accepte « %s »', (value) => {
    expect(nicknameIssue(value)).toBeNull()
  })

  it('reconnaît ses propres clés de message', () => {
    for (const issue of NICKNAME_ISSUES) expect(isNicknameIssue(issue)).toBe(true)
    expect(isNicknameIssue('autre')).toBe(false)
  })
})

describe('SubmissionSchema (architecture §5.6)', () => {
  const valid = {
    nickname: 'ULTRA_225',
    trackIds: [3, 1, 2],
    guestIds: [],
    noticeVersion: '1.0',
    idempotencyKey: '3f2b8c1e-9d4a-4b6f-8a2e-1c5d7e9f0a3b',
    composeDurationS: 95,
    turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
    website: '',
  }

  it('accepte une soumission conforme, sans guest (CA-07)', () => {
    expect(SubmissionSchema.safeParse(valid).success).toBe(true)
  })

  it.each([
    ['pseudo refusé', { nickname: '0707070707' }, 'nickname'],
    ['aucun titre', { trackIds: [] }, 'trackIds'],
    [
      '31 titres',
      { trackIds: Array.from({ length: MAX_TRACKS + 1 }, (_, i) => i + 1) },
      'trackIds',
    ],
    ['titre en double', { trackIds: [1, 1] }, 'trackIds'],
    [
      '11 guests (CA-06)',
      { guestIds: Array.from({ length: MAX_GUESTS + 1 }, (_, i) => i + 1) },
      'guestIds',
    ],
    ['identifiant négatif', { guestIds: [-1] }, 'guestIds'],
    ['clé non UUID v4', { idempotencyKey: 'abc' }, 'idempotencyKey'],
    ['champ piège rempli', { website: 'http://spam' }, 'website'],
    ['jeton vide', { turnstileToken: '' }, 'turnstileToken'],
  ])('refuse : %s', (_label, patch, field) => {
    const result = SubmissionSchema.safeParse({ ...valid, ...patch })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((i) => i.path[0])).toContain(field)
  })

  it('refuse un champ inattendu (pas de donnée personnelle en plus, RG-JUR-03)', () => {
    expect(SubmissionSchema.safeParse({ ...valid, email: 'a@b.ci' }).success).toBe(false)
  })
})
