// LER HERÓI POR QR CODE — câmera + junção das partes de hero-qr.ts. Usa o
// leitor do próprio navegador quando existe (Android) e o jsQR nos outros
// (iPhone, computador), carregado só ao abrir a câmera.
import { useEffect, useRef, useState } from 'react'
import { heroiDaLeitura, somarParte, type HeroiDoQr, type Leitura } from '../../data/hero-qr'

type Leitor = (v: HTMLVideoElement) => Promise<string | null>
interface Detector {
  detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]>
}
interface DetectorClasse {
  new (o: { formats: string[] }): Detector
  getSupportedFormats(): Promise<string[]>
}

const LADO_MAX = 720

async function criarLeitor(): Promise<Leitor> {
  const Nativo = (globalThis as { BarcodeDetector?: DetectorClasse }).BarcodeDetector
  if (Nativo && (await Nativo.getSupportedFormats().catch((): string[] => [])).includes('qr_code')) {
    const d = new Nativo({ formats: ['qr_code'] })
    return async (v) => (await d.detect(v))[0]?.rawValue ?? null
  }
  const { default: jsQR } = await import('jsqr')
  const tela = document.createElement('canvas')
  const g = tela.getContext('2d', { willReadFrequently: true })
  return async (v) => {
    const escala = Math.min(1, LADO_MAX / Math.max(v.videoWidth, v.videoHeight))
    tela.width = Math.round(v.videoWidth * escala)
    tela.height = Math.round(v.videoHeight * escala)
    if (!g || !tela.width || !tela.height) return null
    g.drawImage(v, 0, 0, tela.width, tela.height)
    const { data, width, height } = g.getImageData(0, 0, tela.width, tela.height)
    return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null
  }
}

function motivo(e: unknown): string {
  const nome = e instanceof Error ? e.name : ''
  if (nome === 'NotAllowedError') return 'A câmera está bloqueada. Libere a câmera para este site no navegador.'
  if (nome === 'NotFoundError') return 'Este aparelho não tem câmera disponível.'
  return 'Não consegui abrir a câmera.'
}

export function LeitorQr({ onHeroi, onErro }: { onHeroi: (h: HeroiDoQr) => void; onErro: (msg: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const saida = useRef({ onHeroi, onErro })
  const [leitura, setLeitura] = useState<Leitura | null>(null)
  const [estranho, setEstranho] = useState(false)

  useEffect(() => {
    saida.current = { onHeroi, onErro }
  })

  useEffect(() => {
    let vivo = true
    let fluxo: MediaStream | undefined
    const rodar = async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('sem câmera')
        fluxo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        })
        const v = video.current
        if (!vivo || !v) return fluxo.getTracks().forEach((t) => t.stop())
        v.srcObject = fluxo
        await v.play()
      } catch (e) {
        if (vivo) saida.current.onErro(motivo(e))
        return
      }
      const ler = await criarLeitor()
      let junto: Leitura | null = null
      while (vivo) {
        // um quadro ruim não encerra a leitura
        const texto = video.current ? await ler(video.current).catch(() => null) : null
        if (!vivo) return
        if (texto) {
          const nova = somarParte(junto, texto)
          setEstranho(!nova)
          if (nova && nova !== junto) {
            junto = nova
            setLeitura(nova)
            if (nova.partes.size === nova.total) {
              try {
                const heroi = await heroiDaLeitura(nova)
                if (vivo) saida.current.onHeroi(heroi)
              } catch (e) {
                if (vivo) saida.current.onErro(e instanceof Error ? e.message : String(e))
              }
              return
            }
          }
        }
        await new Promise((r) => setTimeout(r, 60))
      }
    }
    void rodar()
    return () => {
      vivo = false
      fluxo?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <video
        ref={video}
        muted
        playsInline
        aria-label="Câmera"
        style={{ width: '100%', maxHeight: '46vh', objectFit: 'cover', background: '#000' }}
      />
      <div role="status" style={{ color: 'var(--muted)', fontSize: 12.5 }}>
        {leitura
          ? `Lendo: ${leitura.partes.size} de ${leitura.total}. Mantenha a câmera apontada.`
          : estranho
            ? 'Este QR code não é de um herói do Pleitost.'
            : 'Aponte para o QR code do herói.'}
      </div>
    </div>
  )
}
