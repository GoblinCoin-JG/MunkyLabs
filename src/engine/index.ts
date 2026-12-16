import { playerPage } from './playerPage'
import { asset } from '../assets'
import type { GameConfig } from './types'
export type { GameConfig, GameStatus, Place, Controller } from './types'
export { mountGame } from './runtime'

// Everything needed is embedded. Exported games can be played from file:// offline.
export async function gameHTML(config: GameConfig, look?: import('./presentation').PlayerLook): Promise<string> {
  const response = await fetch(asset('/engine.js'))
  if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
    throw new Error('Game export runtime unavailable. Run the project build first.')
  const source = (await response.text()).replace(/<\/script/gi, '<\\/script')
  const data = JSON.stringify(config).replaceAll('<', '\\u003c')
  return playerPage(
    config.title,
    `<script>${source}</script><script>window.MunkyGame.start(${data})</script>`,
    look,
  )
}
