// @vitest-environment jsdom
// Trocar o nome do herói: o personagem é o mesmo id, e o companheiro (que
// aponta o tutor pelo nome) continua dele.
import { beforeEach, describe, expect, it } from 'vitest'
import {
  __resetLocalStoreForTests,
  createLocalEntity,
  emptyHeroFrontmatter,
  getLocalDoc,
  localDocByBasename,
  setLocalEntityFm,
  setLocalEntityFmMany,
} from '../src/data/local-entities'
import { comObjetivo, objetivosDe } from '../src/data/objetivos'

const heroi = (nome: string) => createLocalEntity('Heroi', nome, { ...emptyHeroFrontmatter(), nome })
const bicho = (nome: string, tutor: string) => createLocalEntity('CompanheiroAnimal', nome, { nome, Tutor: tutor })
const tutorDe = (id: string) => getLocalDoc(id)!.frontmatter['Tutor']

beforeEach(() => {
  localStorage.clear()
  __resetLocalStoreForTests()
})

describe('trocar o nome do herói', () => {
  it('leva os companheiros dele e só os dele', () => {
    const ana = heroi('Ana')
    heroi('Mariana')
    const lobo = bicho('Lobo', '[[Ana]]')
    const urso = bicho('Urso', '[[Mariana]]')
    const solto = bicho('Solto', '')
    setLocalEntityFm(ana, 'nome', 'Ana Terra')
    expect(tutorDe(lobo)).toBe('[[Ana Terra]]')
    expect(localDocByBasename('Ana Terra')!.id).toBe(ana)
    expect([tutorDe(urso), tutorDe(solto)]).toEqual(['[[Mariana]]', ''])
    setLocalEntityFmMany(ana, [['nome', 'Terra']])
    expect(tutorDe(lobo)).toBe('[[Terra]]')
  })

  it('homônimo: o companheiro é de quem o link acha', () => {
    const primeira = heroi('Ana')
    const segunda = heroi('Ana')
    const lobo = bicho('Lobo', '[[Ana]]')
    setLocalEntityFm(segunda, 'nome', 'Outra')
    expect(tutorDe(lobo)).toBe('[[Ana]]')
    setLocalEntityFm(primeira, 'nome', 'Bia')
    expect(tutorDe(lobo)).toBe('[[Bia]]')
  })

  it('nome apagado não solta o companheiro, e as cartas de objetivo ficam', () => {
    const ana = heroi('Ana')
    const lobo = bicho('Lobo', '[[Ana]]')
    for (const [p, v] of comObjetivo(getLocalDoc(ana)!.frontmatter, { id: 'c1', nome: 'Carta', icone: '🎯', publico: 'a', privado: 'b' }))
      setLocalEntityFm(ana, p, v)
    setLocalEntityFm(ana, 'nome', '')
    expect(tutorDe(lobo)).toBe('[[Ana]]')
    setLocalEntityFm(ana, 'nome', 'Bia')
    expect(tutorDe(lobo)).toBe('[[Bia]]')
    expect(objetivosDe(getLocalDoc(ana)!.frontmatter).map((o) => o.id)).toEqual(['c1'])
  })
})
